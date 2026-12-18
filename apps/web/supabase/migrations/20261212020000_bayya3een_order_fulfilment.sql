/*
 * Bayya3een | بياعين — Payment confirmation and order stages (Phase 1, step 3)
 *
 * The admin panel changes an order only through these functions; direct
 * writes to orders and order_items are closed.
 *
 *   - confirm_order_payment(): an employee with edit access to orders or
 *     finance types the transfer number and the amount from the bank/wallet
 *     app. Both must match the order. The employee's name is kept on the order.
 *     A transfer that arrives after the 2 hours still works if the stock is
 *     still there; it is taken again.
 *   - reject_order_payment(): wrong or missing transfer. The customer gets the
 *     reason and a fresh payment window.
 *   - advance_order(): confirmed → processing → shipped (tracking number) →
 *     delivered.
 *   - admin_cancel_order(): before shipping. Stock goes back; a paid order is
 *     marked refund_due (the refund itself is step 5).
 *   - order_events: one line per status change, with who did it.
 */

-- ── who may do what ───────────────────────────────────────────────────────
create or replace function public.admin_section_access(p_section text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select p.access
      from public.admin_team t
      join public.admin_role_permissions p on p.role_key = t.role_key
     where t.auth_user_id = auth.uid()
       and t.is_active
       and p.section_key = p_section
  ), 'none');
$$;

revoke all on function public.admin_section_access(text) from public, anon;
grant execute on function public.admin_section_access(text) to authenticated;

create or replace function public.admin_name()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select t.name from public.admin_team t where t.auth_user_id = auth.uid() and t.is_active;
$$;

revoke all on function public.admin_name() from public, anon, authenticated;

-- ── order columns ─────────────────────────────────────────────────────────
alter table public.orders
  add column if not exists payment_confirmed_at timestamptz,
  add column if not exists payment_confirmed_by uuid references auth.users (id) on delete set null,
  add column if not exists payment_confirmed_by_name text,
  add column if not exists payment_rejected_reason text,
  add column if not exists courier_name text,
  add column if not exists tracking_number text,
  add column if not exists processing_at timestamptz,
  add column if not exists shipped_at timestamptz,
  add column if not exists delivered_at timestamptz;

alter table public.orders drop constraint if exists orders_payment_status_valid;
alter table public.orders add constraint orders_payment_status_valid
  check (payment_status in ('awaiting', 'submitted', 'paid', 'expired', 'cancelled', 'refund_due', 'refunded'));

-- ── order_events ──────────────────────────────────────────────────────────
create table if not exists public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_name text not null,
  actor_kind text not null,
  status public.order_status not null,
  payment_status text not null,
  note text
);

create index if not exists order_events_order_idx on public.order_events (order_id, at);

alter table public.order_events enable row level security;
revoke all on public.order_events from anon, authenticated;
grant select on public.order_events to authenticated;

drop policy if exists order_events_admin_read on public.order_events;
create policy order_events_admin_read on public.order_events
  for select to authenticated
  using (public.is_platform_admin());

-- Functions put a reason in bayya3een.order_note before changing an order.
create or replace function public.order_log_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor record;
begin
  if tg_op = 'UPDATE'
     and new.status is not distinct from old.status
     and new.payment_status is not distinct from old.payment_status then
    return null;
  end if;

  select * into v_actor from public.audit_actor();

  insert into public.order_events (order_id, actor_id, actor_name, actor_kind, status, payment_status, note)
  values (
    new.id,
    v_actor.actor_id,
    coalesce(
      public.admin_name(),
      (select c.full_name from public.customers c where c.id = auth.uid()),
      v_actor.actor_name
    ),
    v_actor.actor_kind,
    new.status,
    new.payment_status,
    nullif(current_setting('bayya3een.order_note', true), '')
  );
  return null;
end;
$$;

drop trigger if exists order_log_event on public.orders;
create trigger order_log_event
  after insert or update of status, payment_status on public.orders
  for each row execute function public.order_log_event();

-- ── close direct writes ───────────────────────────────────────────────────
revoke insert, update, delete, truncate on public.orders from authenticated;
revoke insert, update, delete, truncate on public.order_items from authenticated;

-- ── helpers ───────────────────────────────────────────────────────────────
create or replace function public.order_require_edit()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.admin_section_access('orders') <> 'edit' then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.order_require_edit() from public, anon, authenticated;

create or replace function public.order_set_items(p_order_id uuid, p_status public.order_status)
returns void
language sql
security definer
set search_path = public
as $$
  update public.order_items
     set status = p_status, updated_at = now()
   where order_id = p_order_id
     and status not in ('cancelled', 'returned', 'refunded');
$$;

revoke all on function public.order_set_items(uuid, public.order_status) from public, anon, authenticated;

-- ── confirm payment ───────────────────────────────────────────────────────
create or replace function public.confirm_order_payment(
  p_order_id uuid,
  p_reference text,
  p_amount numeric
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_ref text := upper(regexp_replace(coalesce(p_reference, ''), '\s', '', 'g'));
  v_order public.orders;
  v_short record;
begin
  if public.admin_section_access('orders') <> 'edit'
     and public.admin_section_access('finance') <> 'edit' then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if v_ref !~ '^[A-Z0-9-]{6,40}$' then
    raise exception 'invalid_reference' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if v_order.payment_status not in ('awaiting', 'submitted', 'expired') then
    raise exception 'payment_not_awaited' using errcode = 'P0001', detail = v_order.payment_status;
  end if;
  if v_order.payment_reference is not null and v_order.payment_reference <> v_ref then
    raise exception 'reference_mismatch' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <> v_order.total_egp then
    raise exception 'amount_mismatch' using errcode = 'P0001', detail = v_order.total_egp::text;
  end if;

  -- Paid after the window closed: take the stock again if it is still there.
  if v_order.payment_status = 'expired' then
    perform 1 from public.products p
      join public.order_items i on i.product_id = p.id
     where i.order_id = v_order.id
     order by p.id
       for update of p;

    select i.product_name_ar into v_short
      from public.order_items i
      left join public.products p on p.id = i.product_id
     where i.order_id = v_order.id
       and (p.id is null or p.stock < i.qty)
     limit 1;
    if found then
      raise exception 'stock_gone' using errcode = 'P0001', detail = v_short.product_name_ar;
    end if;

    update public.products p
       set stock = p.stock - i.qty
      from public.order_items i
     where i.order_id = v_order.id and i.product_id = p.id;

    update public.order_items set status = 'new', updated_at = now() where order_id = v_order.id;
  end if;

  perform set_config('bayya3een.order_note', 'رقم العملية ' || v_ref, true);

  begin
    update public.orders
       set payment_reference = v_ref,
           payment_status = 'paid',
           payment_confirmed_at = now(),
           payment_confirmed_by = auth.uid(),
           payment_confirmed_by_name = public.admin_name(),
           payment_rejected_reason = null,
           status = 'confirmed',
           confirmed_at = now(),
           cancelled_at = null,
           cancel_reason = null,
           updated_at = now()
     where id = v_order.id;
  exception when unique_violation then
    raise exception 'reference_used' using errcode = 'P0001';
  end;

  perform public.order_set_items(v_order.id, 'confirmed');
  perform set_config('bayya3een.order_note', '', true);

  return jsonb_build_object('order_id', v_order.id, 'status', 'confirmed', 'payment_status', 'paid');
end;
$$;

revoke all on function public.confirm_order_payment(uuid, text, numeric) from public, anon;
grant execute on function public.confirm_order_payment(uuid, text, numeric) to authenticated;

-- ── reject payment ────────────────────────────────────────────────────────
create or replace function public.reject_order_payment(p_order_id uuid, p_reason text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_hours integer;
begin
  if public.admin_section_access('orders') <> 'edit'
     and public.admin_section_access('finance') <> 'edit' then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if length(v_reason) < 3 or length(v_reason) > 300 then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if v_order.payment_status <> 'submitted' then
    raise exception 'payment_not_submitted' using errcode = 'P0001', detail = v_order.payment_status;
  end if;

  select payment_hold_hours into v_hours from public.platform_settings where id = 'default';

  perform set_config('bayya3een.order_note', v_reason, true);
  update public.orders
     set payment_status = 'awaiting',
         payment_reference = null,
         payment_submitted_at = null,
         payment_rejected_reason = v_reason,
         payment_due_at = now() + make_interval(hours => v_hours),
         updated_at = now()
   where id = v_order.id;
  perform set_config('bayya3een.order_note', '', true);

  return jsonb_build_object('order_id', v_order.id, 'payment_status', 'awaiting');
end;
$$;

revoke all on function public.reject_order_payment(uuid, text) from public, anon;
grant execute on function public.reject_order_payment(uuid, text) to authenticated;

-- ── move an order forward ─────────────────────────────────────────────────
create or replace function public.advance_order(
  p_order_id uuid,
  p_to text,
  p_courier text default null,
  p_tracking text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_from text;
  v_tracking text := nullif(btrim(coalesce(p_tracking, '')), '');
  v_courier text := nullif(btrim(coalesce(p_courier, '')), '');
begin
  perform public.order_require_edit();

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  v_from := v_order.status::text;

  if not (v_from, p_to) in (('confirmed', 'processing'), ('processing', 'shipped'), ('shipped', 'delivered')) then
    raise exception 'bad_transition' using errcode = 'P0001', detail = v_from || '→' || coalesce(p_to, '');
  end if;
  if v_order.payment_status <> 'paid' then
    raise exception 'not_paid' using errcode = 'P0001';
  end if;
  if p_to = 'shipped' and (v_tracking is null or v_courier is null) then
    raise exception 'tracking_required' using errcode = 'P0001';
  end if;
  if v_tracking is not null and length(v_tracking) > 60 or v_courier is not null and length(v_courier) > 60 then
    raise exception 'tracking_too_long' using errcode = 'P0001';
  end if;

  if p_to = 'shipped' then
    perform set_config('bayya3een.order_note', v_courier || ' · ' || v_tracking, true);
  end if;

  update public.orders
     set status = p_to::public.order_status,
         processing_at = case when p_to = 'processing' then now() else processing_at end,
         shipped_at = case when p_to = 'shipped' then now() else shipped_at end,
         delivered_at = case when p_to = 'delivered' then now() else delivered_at end,
         courier_name = case when p_to = 'shipped' then v_courier else courier_name end,
         tracking_number = case when p_to = 'shipped' then v_tracking else tracking_number end,
         updated_at = now()
   where id = v_order.id;

  perform public.order_set_items(v_order.id, p_to::public.order_status);
  perform set_config('bayya3een.order_note', '', true);

  return jsonb_build_object('order_id', v_order.id, 'status', p_to);
end;
$$;

revoke all on function public.advance_order(uuid, text, text, text) from public, anon;
grant execute on function public.advance_order(uuid, text, text, text) to authenticated;

-- ── cancel from the panel ─────────────────────────────────────────────────
create or replace function public.admin_cancel_order(p_order_id uuid, p_reason text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_pay text;
begin
  perform public.order_require_edit();
  if length(v_reason) < 3 or length(v_reason) > 300 then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if v_order.status not in ('new', 'confirmed', 'processing') then
    raise exception 'cannot_cancel' using errcode = 'P0001', detail = v_order.status::text;
  end if;

  v_pay := case v_order.payment_status
    when 'paid' then 'refund_due'
    when 'expired' then 'expired'
    else 'cancelled'
  end;

  perform set_config('bayya3een.order_note', v_reason, true);
  update public.orders
     set status = 'cancelled',
         payment_status = v_pay,
         cancel_reason = 'admin',
         cancelled_at = now(),
         updated_at = now()
   where id = v_order.id;
  perform set_config('bayya3een.order_note', '', true);

  perform public.order_set_items(v_order.id, 'cancelled');
  -- Expired orders already gave their stock back.
  if v_order.payment_status <> 'expired' then
    perform public.order_restock(v_order.id);
  end if;

  return jsonb_build_object('order_id', v_order.id, 'status', 'cancelled', 'payment_status', v_pay);
end;
$$;

revoke all on function public.admin_cancel_order(uuid, text) from public, anon;
grant execute on function public.admin_cancel_order(uuid, text) to authenticated;
