-- Bayya3een | بياعين — returns and refunds (phase 1, step 5).
--
-- Rules (BRD §12 + decision of 2026-12-12):
--   * A customer can ask to return delivered items within
--     platform_settings.return_window_days (14) of delivery, a line or part of
--     a line at a time.
--   * Fault returns (defective / wrong item / damaged): full money back for the
--     items, their share of the service fee, and the original shipping when the
--     return completes the order. Pickup is free.
--   * Changed mind: the items only, minus platform_settings.return_shipping_fee_egp.
--   * Flow: requested → approved (pickup) → received (inspected, restock or
--     not) → refunded (finance sends the money and types the transfer number).
--     requested → rejected (reason) / cancelled (by the customer).
--   * Order status follows BRD: delivered → returned (every unit back) →
--     refunded (every unit refunded). Partial returns keep the order delivered.
--   * Paid orders cancelled before shipping sit at payment_status refund_due;
--     refund_cancelled_order closes them.
-- Commission holds/reversals land with the ledger in step 6.

-- ── settings ──────────────────────────────────────────────────────────────
alter table public.platform_settings
  add column if not exists return_shipping_fee_egp numeric(10, 2) not null default 50;

do $$ begin
  alter table public.platform_settings
    add constraint platform_settings_return_fee_range
    check (return_shipping_fee_egp between 0 and 1000);
exception when duplicate_object then null; end $$;

-- ── refunds on cancelled orders ───────────────────────────────────────────
alter table public.orders
  add column if not exists refund_reference text,
  add column if not exists refunded_at timestamptz,
  add column if not exists refunded_by uuid,
  add column if not exists refunded_by_name text;

create unique index if not exists orders_refund_reference_key
  on public.orders (refund_reference) where refund_reference is not null;

-- ── tables ────────────────────────────────────────────────────────────────
create sequence if not exists public.return_code_seq start 100001;

create table if not exists public.order_returns (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('RT-' || nextval('public.return_code_seq')),
  order_id uuid not null references public.orders (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  reason text not null
    check (reason in ('changed_mind', 'defective', 'wrong_item', 'damaged')),
  details text check (details is null or length(details) <= 500),
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'received', 'refunded', 'rejected', 'cancelled')),
  items_egp numeric(12, 2) not null check (items_egp >= 0),
  shipping_refund_egp numeric(12, 2) not null default 0 check (shipping_refund_egp >= 0),
  service_fee_refund_egp numeric(12, 2) not null default 0 check (service_fee_refund_egp >= 0),
  return_fee_egp numeric(12, 2) not null default 0 check (return_fee_egp >= 0),
  refund_egp numeric(12, 2) not null check (refund_egp >= 0),
  refund_method text not null check (refund_method in ('instapay', 'wallet')),
  refund_to text not null check (length(refund_to) between 3 and 80),
  pickup_courier text check (pickup_courier is null or length(pickup_courier) <= 60),
  pickup_tracking text check (pickup_tracking is null or length(pickup_tracking) <= 60),
  restocked boolean,
  reject_reason text check (reject_reason is null or length(reject_reason) <= 300),
  refund_reference text,
  handled_by_name text,
  refunded_by uuid,
  refunded_by_name text,
  requested_at timestamptz not null default now(),
  approved_at timestamptz,
  received_at timestamptz,
  refunded_at timestamptz,
  rejected_at timestamptz,
  cancelled_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists order_returns_order_idx on public.order_returns (order_id);
create index if not exists order_returns_status_idx on public.order_returns (status);
create unique index if not exists order_returns_refund_reference_key
  on public.order_returns (refund_reference) where refund_reference is not null;

create table if not exists public.order_return_items (
  return_id uuid not null references public.order_returns (id) on delete cascade,
  order_item_id uuid not null references public.order_items (id) on delete cascade,
  qty integer not null check (qty > 0),
  unit_price_egp numeric(12, 2) not null check (unit_price_egp >= 0),
  primary key (return_id, order_item_id)
);

alter table public.order_returns enable row level security;
alter table public.order_return_items enable row level security;

revoke all on public.order_returns, public.order_return_items from anon, authenticated;
grant select on public.order_returns, public.order_return_items to authenticated;

drop policy if exists order_returns_customer_read on public.order_returns;
create policy order_returns_customer_read on public.order_returns
  for select to authenticated using (customer_id = auth.uid());

drop policy if exists order_returns_admin_read on public.order_returns;
create policy order_returns_admin_read on public.order_returns
  for select to authenticated using (public.is_platform_admin());

drop policy if exists order_return_items_customer_read on public.order_return_items;
create policy order_return_items_customer_read on public.order_return_items
  for select to authenticated using (
    exists (select 1 from public.order_returns r
             where r.id = order_return_items.return_id and r.customer_id = auth.uid())
  );

drop policy if exists order_return_items_admin_read on public.order_return_items;
create policy order_return_items_admin_read on public.order_return_items
  for select to authenticated using (public.is_platform_admin());

drop trigger if exists audit_row on public.order_returns;
create trigger audit_row
  after insert or update or delete on public.order_returns
  for each row execute function public.audit_row();

-- ── helpers ───────────────────────────────────────────────────────────────
-- A history line on the order for return steps (status itself may not change).
create or replace function public.order_note_event(p_order_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor record;
begin
  select * into v_actor from public.audit_actor();
  insert into public.order_events (order_id, actor_id, actor_name, actor_kind, status, payment_status, note)
  select o.id,
         v_actor.actor_id,
         coalesce(
           public.admin_name(),
           (select c.full_name from public.customers c where c.id = auth.uid()),
           v_actor.actor_name
         ),
         v_actor.actor_kind,
         o.status,
         o.payment_status,
         p_note
    from public.orders o
   where o.id = p_order_id;
end;
$$;

revoke all on function public.order_note_event(uuid, text) from public, anon, authenticated;

create or replace function public.money_reference(p_reference text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(coalesce(p_reference, ''), '\s', '', 'g'));
$$;

-- Units of an order line already claimed by live returns.
create or replace function public.order_item_returned_qty(p_order_item_id uuid, p_except uuid default null)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(ri.qty), 0)::int
    from public.order_return_items ri
    join public.order_returns r on r.id = ri.return_id
   where ri.order_item_id = p_order_item_id
     and r.status not in ('rejected', 'cancelled')
     and (p_except is null or r.id <> p_except);
$$;

revoke all on function public.order_item_returned_qty(uuid, uuid) from public, anon, authenticated;

-- Money for a prospective return. Validates the lines; no ownership check
-- (callers do that). Returns the amounts plus the normalised lines.
create or replace function public.return_amounts(p_order public.orders, p_items jsonb, p_reason text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_window int;
  v_fee numeric;
  v_line jsonb;
  v_item public.order_items;
  v_qty int;
  v_lines jsonb := '[]'::jsonb;
  v_items numeric := 0;
  v_fault boolean;
  v_units_order int;
  v_units_back int;
  v_units_now int := 0;
  v_shipping numeric := 0;
  v_service numeric := 0;
  v_return_fee numeric := 0;
  v_seen uuid[] := '{}';
begin
  if p_reason is null or p_reason not in ('changed_mind', 'defective', 'wrong_item', 'damaged') then
    raise exception 'invalid_reason' using errcode = 'P0001';
  end if;

  select return_window_days, return_shipping_fee_egp into v_window, v_fee
    from public.platform_settings limit 1;

  if p_order.status <> 'delivered' or p_order.delivered_at is null then
    raise exception 'not_returnable' using errcode = 'P0001', detail = p_order.status::text;
  end if;
  if now() > p_order.delivered_at + make_interval(days => v_window) then
    raise exception 'return_window_closed' using errcode = 'P0001', detail = v_window::text;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'no_items' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'too_many_items' using errcode = 'P0001';
  end if;

  for v_line in select * from jsonb_array_elements(p_items) loop
    begin
      v_qty := (v_line ->> 'qty')::int;
      select * into v_item from public.order_items
       where id = (v_line ->> 'order_item_id')::uuid and order_id = p_order.id;
    exception when others then
      raise exception 'invalid_item' using errcode = 'P0001';
    end;
    if v_item.id is null then
      raise exception 'invalid_item' using errcode = 'P0001';
    end if;
    if v_item.id = any (v_seen) then
      raise exception 'duplicate_item' using errcode = 'P0001';
    end if;
    v_seen := v_seen || v_item.id;
    if v_qty is null or v_qty < 1 then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end if;
    if v_item.status <> 'delivered'
       or v_qty > v_item.qty - public.order_item_returned_qty(v_item.id) then
      raise exception 'qty_not_returnable' using errcode = 'P0001', detail = v_item.id::text;
    end if;

    v_items := v_items + v_item.unit_price_egp * v_qty;
    v_units_now := v_units_now + v_qty;
    v_lines := v_lines || jsonb_build_object(
      'order_item_id', v_item.id,
      'qty', v_qty,
      'unit_price_egp', v_item.unit_price_egp,
      'name_ar', v_item.product_name_ar,
      'options_ar', v_item.options_ar
    );
  end loop;

  v_fault := p_reason <> 'changed_mind';

  select coalesce(sum(qty), 0) into v_units_order from public.order_items where order_id = p_order.id;
  select coalesce(sum(public.order_item_returned_qty(id)), 0) into v_units_back
    from public.order_items where order_id = p_order.id;

  if v_fault then
    if v_units_back + v_units_now >= v_units_order then
      v_shipping := p_order.shipping_fee_egp;
    end if;
    if p_order.subtotal_egp > 0 then
      v_service := round(p_order.service_fee_egp * v_items / p_order.subtotal_egp, 2);
    end if;
  else
    v_return_fee := least(coalesce(v_fee, 0), v_items);
  end if;

  return jsonb_build_object(
    'reason', p_reason,
    'fault', v_fault,
    'lines', v_lines,
    'items_egp', round(v_items, 2),
    'shipping_refund_egp', v_shipping,
    'service_fee_refund_egp', v_service,
    'return_fee_egp', v_return_fee,
    'refund_egp', round(v_items + v_shipping + v_service - v_return_fee, 2),
    'window_ends_at', p_order.delivered_at + make_interval(days => v_window)
  );
end;
$$;

revoke all on function public.return_amounts(public.orders, jsonb, text) from public, anon, authenticated;

-- ── customer ──────────────────────────────────────────────────────────────
create or replace function public.quote_my_return(p_order_id uuid, p_items jsonb, p_reason text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id and customer_id = auth.uid();
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  return public.return_amounts(v_order, p_items, p_reason);
end;
$$;

revoke all on function public.quote_my_return(uuid, jsonb, text) from public, anon;
grant execute on function public.quote_my_return(uuid, jsonb, text) to authenticated;

create or replace function public.request_return(
  p_order_id uuid,
  p_items jsonb,
  p_reason text,
  p_details text,
  p_refund_method text,
  p_refund_to text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_q jsonb;
  v_to text := lower(regexp_replace(coalesce(p_refund_to, ''), '\s', '', 'g'));
  v_details text := nullif(btrim(coalesce(p_details, '')), '');
  v_ret public.order_returns;
begin
  if auth.uid() is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders
   where id = p_order_id and customer_id = auth.uid()
   for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.order_returns
              where order_id = v_order.id and status in ('requested', 'approved', 'received')) then
    raise exception 'return_open' using errcode = 'P0001';
  end if;

  if p_refund_method = 'wallet' then
    v_to := translate(v_to, '٠١٢٣٤٥٦٧٨٩', '0123456789');
    if v_to ~ '^\+?20' then v_to := '0' || regexp_replace(v_to, '^\+?20', ''); end if;
    if v_to !~ '^01[0125][0-9]{8}$' then
      raise exception 'invalid_refund_to' using errcode = 'P0001';
    end if;
  elsif p_refund_method = 'instapay' then
    v_to := translate(v_to, '٠١٢٣٤٥٦٧٨٩', '0123456789');
    if v_to !~ '^01[0125][0-9]{8}$' and v_to !~ '^[a-z0-9._-]{2,40}@instapay$' then
      raise exception 'invalid_refund_to' using errcode = 'P0001';
    end if;
  else
    raise exception 'invalid_refund_method' using errcode = 'P0001';
  end if;

  if v_details is not null and length(v_details) > 500 then
    raise exception 'details_too_long' using errcode = 'P0001';
  end if;

  v_q := public.return_amounts(v_order, p_items, p_reason);

  insert into public.order_returns (
    order_id, customer_id, reason, details, items_egp, shipping_refund_egp,
    service_fee_refund_egp, return_fee_egp, refund_egp, refund_method, refund_to
  ) values (
    v_order.id, auth.uid(), p_reason, v_details,
    (v_q ->> 'items_egp')::numeric, (v_q ->> 'shipping_refund_egp')::numeric,
    (v_q ->> 'service_fee_refund_egp')::numeric, (v_q ->> 'return_fee_egp')::numeric,
    (v_q ->> 'refund_egp')::numeric, p_refund_method, v_to
  ) returning * into v_ret;

  insert into public.order_return_items (return_id, order_item_id, qty, unit_price_egp)
  select v_ret.id, (l ->> 'order_item_id')::uuid, (l ->> 'qty')::int, (l ->> 'unit_price_egp')::numeric
    from jsonb_array_elements(v_q -> 'lines') l;

  perform public.order_note_event(v_order.id, 'طلب مرتجع ' || v_ret.code);

  return jsonb_build_object('return_id', v_ret.id, 'code', v_ret.code, 'refund_egp', v_ret.refund_egp);
end;
$$;

revoke all on function public.request_return(uuid, jsonb, text, text, text, text) from public, anon;
grant execute on function public.request_return(uuid, jsonb, text, text, text, text) to authenticated;

create or replace function public.cancel_my_return(p_return_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_ret public.order_returns;
begin
  select * into v_ret from public.order_returns
   where id = p_return_id and customer_id = auth.uid()
   for update;
  if not found then
    raise exception 'return_not_found' using errcode = 'P0001';
  end if;
  if v_ret.status <> 'requested' then
    raise exception 'cannot_cancel_return' using errcode = 'P0001', detail = v_ret.status;
  end if;

  update public.order_returns
     set status = 'cancelled', cancelled_at = now(), updated_at = now()
   where id = v_ret.id;
  perform public.order_note_event(v_ret.order_id, 'العميل لغى المرتجع ' || v_ret.code);
  return jsonb_build_object('return_id', v_ret.id, 'status', 'cancelled');
end;
$$;

revoke all on function public.cancel_my_return(uuid) from public, anon;
grant execute on function public.cancel_my_return(uuid) to authenticated;

-- ── admin: operations ─────────────────────────────────────────────────────
create or replace function public.approve_return(p_return_id uuid, p_courier text, p_tracking text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_ret public.order_returns;
  v_courier text := nullif(btrim(coalesce(p_courier, '')), '');
  v_tracking text := nullif(btrim(coalesce(p_tracking, '')), '');
begin
  perform public.order_require_edit();
  select * into v_ret from public.order_returns where id = p_return_id for update;
  if not found then
    raise exception 'return_not_found' using errcode = 'P0001';
  end if;
  if v_ret.status <> 'requested' then
    raise exception 'bad_return_step' using errcode = 'P0001', detail = v_ret.status;
  end if;

  update public.order_returns
     set status = 'approved', approved_at = now(), updated_at = now(),
         pickup_courier = v_courier, pickup_tracking = v_tracking,
         handled_by_name = public.admin_name()
   where id = v_ret.id;
  perform public.order_note_event(v_ret.order_id, 'المرتجع ' || v_ret.code || ' اتوافق عليه');
  return jsonb_build_object('return_id', v_ret.id, 'status', 'approved');
end;
$$;

create or replace function public.reject_return(p_return_id uuid, p_reason text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_ret public.order_returns;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  perform public.order_require_edit();
  if length(v_reason) < 3 or length(v_reason) > 300 then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;
  select * into v_ret from public.order_returns where id = p_return_id for update;
  if not found then
    raise exception 'return_not_found' using errcode = 'P0001';
  end if;
  if v_ret.status not in ('requested', 'approved') then
    raise exception 'bad_return_step' using errcode = 'P0001', detail = v_ret.status;
  end if;

  update public.order_returns
     set status = 'rejected', rejected_at = now(), updated_at = now(),
         reject_reason = v_reason, handled_by_name = public.admin_name()
   where id = v_ret.id;
  perform public.order_note_event(v_ret.order_id, 'المرتجع ' || v_ret.code || ' اترفض: ' || v_reason);
  return jsonb_build_object('return_id', v_ret.id, 'status', 'rejected');
end;
$$;

create or replace function public.receive_return(p_return_id uuid, p_restock boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_ret public.order_returns;
begin
  perform public.order_require_edit();
  if p_restock is null then
    raise exception 'restock_required' using errcode = 'P0001';
  end if;
  select * into v_ret from public.order_returns where id = p_return_id for update;
  if not found then
    raise exception 'return_not_found' using errcode = 'P0001';
  end if;
  if v_ret.status <> 'approved' then
    raise exception 'bad_return_step' using errcode = 'P0001', detail = v_ret.status;
  end if;

  perform 1 from public.orders where id = v_ret.order_id for update;

  update public.order_returns
     set status = 'received', received_at = now(), updated_at = now(),
         restocked = p_restock, handled_by_name = public.admin_name()
   where id = v_ret.id;

  if p_restock then
    update public.products p
       set stock = p.stock + ri.qty, updated_at = now()
      from public.order_return_items ri
      join public.order_items oi on oi.id = ri.order_item_id
     where ri.return_id = v_ret.id and p.id = oi.product_id;
  end if;

  -- Lines whose every unit is back.
  update public.order_items oi
     set status = 'returned', updated_at = now()
   where oi.id in (select order_item_id from public.order_return_items where return_id = v_ret.id)
     and oi.qty <= (
       select coalesce(sum(ri.qty), 0)
         from public.order_return_items ri
         join public.order_returns r on r.id = ri.return_id
        where ri.order_item_id = oi.id and r.status in ('received', 'refunded')
     );

  if not exists (select 1 from public.order_items
                  where order_id = v_ret.order_id and status not in ('returned', 'refunded')) then
    perform set_config('bayya3een.order_note', 'كل المنتجات رجعت · ' || v_ret.code, true);
    update public.orders set status = 'returned', updated_at = now() where id = v_ret.order_id;
    perform set_config('bayya3een.order_note', '', true);
  else
    perform public.order_note_event(v_ret.order_id, 'المرتجع ' || v_ret.code || ' وصل'
      || case when p_restock then ' ورجع المخزن' else ' (مش راجع للبيع)' end);
  end if;

  return jsonb_build_object('return_id', v_ret.id, 'status', 'received');
end;
$$;

-- ── admin: money ──────────────────────────────────────────────────────────
create or replace function public.refund_require_access()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.admin_section_access('orders') <> 'edit'
     and public.admin_section_access('finance') <> 'edit' then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.refund_require_access() from public, anon, authenticated;

create or replace function public.refund_reference_taken(p_ref text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.order_returns where refund_reference = p_ref)
      or exists (select 1 from public.orders where refund_reference = p_ref);
$$;

revoke all on function public.refund_reference_taken(text) from public, anon, authenticated;

create or replace function public.refund_return(p_return_id uuid, p_reference text, p_amount numeric)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_ret public.order_returns;
  v_ref text := public.money_reference(p_reference);
  v_all boolean;
begin
  perform public.refund_require_access();
  if v_ref !~ '^[A-Z0-9-]{6,40}$' then
    raise exception 'invalid_reference' using errcode = 'P0001';
  end if;
  select * into v_ret from public.order_returns where id = p_return_id for update;
  if not found then
    raise exception 'return_not_found' using errcode = 'P0001';
  end if;
  if v_ret.status <> 'received' then
    raise exception 'bad_return_step' using errcode = 'P0001', detail = v_ret.status;
  end if;
  if p_amount is null or p_amount <> v_ret.refund_egp then
    raise exception 'amount_mismatch' using errcode = 'P0001', detail = v_ret.refund_egp::text;
  end if;
  if public.refund_reference_taken(v_ref) then
    raise exception 'reference_used' using errcode = 'P0001';
  end if;

  perform 1 from public.orders where id = v_ret.order_id for update;

  update public.order_returns
     set status = 'refunded', refunded_at = now(), updated_at = now(),
         refund_reference = v_ref, refunded_by = auth.uid(), refunded_by_name = public.admin_name()
   where id = v_ret.id;

  update public.order_items oi
     set status = 'refunded', updated_at = now()
   where oi.status = 'returned'
     and oi.id in (select order_item_id from public.order_return_items where return_id = v_ret.id)
     and not exists (
       select 1 from public.order_return_items ri
         join public.order_returns r on r.id = ri.return_id
        where ri.order_item_id = oi.id and r.status = 'received'
     );

  v_all := not exists (select 1 from public.order_items
                        where order_id = v_ret.order_id and status <> 'refunded');
  if v_all then
    perform set_config('bayya3een.order_note', 'اترد المبلغ · ' || v_ret.code || ' · ' || v_ref, true);
    update public.orders
       set status = 'refunded', payment_status = 'refunded', updated_at = now()
     where id = v_ret.order_id;
    perform set_config('bayya3een.order_note', '', true);
  else
    perform public.order_note_event(v_ret.order_id,
      'اترد ' || v_ret.refund_egp || ' جنيه · ' || v_ret.code || ' · ' || v_ref);
  end if;

  return jsonb_build_object('return_id', v_ret.id, 'status', 'refunded', 'order_refunded', v_all);
end;
$$;

create or replace function public.refund_cancelled_order(p_order_id uuid, p_reference text, p_amount numeric)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_ref text := public.money_reference(p_reference);
begin
  perform public.refund_require_access();
  if v_ref !~ '^[A-Z0-9-]{6,40}$' then
    raise exception 'invalid_reference' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;
  if v_order.payment_status <> 'refund_due' then
    raise exception 'refund_not_due' using errcode = 'P0001', detail = v_order.payment_status;
  end if;
  if p_amount is null or p_amount <> v_order.total_egp then
    raise exception 'amount_mismatch' using errcode = 'P0001', detail = v_order.total_egp::text;
  end if;
  if public.refund_reference_taken(v_ref) then
    raise exception 'reference_used' using errcode = 'P0001';
  end if;

  perform set_config('bayya3een.order_note', 'اترد المبلغ · ' || v_ref, true);
  update public.orders
     set payment_status = 'refunded', refund_reference = v_ref, refunded_at = now(),
         refunded_by = auth.uid(), refunded_by_name = public.admin_name(), updated_at = now()
   where id = v_order.id;
  perform set_config('bayya3een.order_note', '', true);

  return jsonb_build_object('order_id', v_order.id, 'payment_status', 'refunded');
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'approve_return(uuid, text, text)',
    'reject_return(uuid, text)',
    'receive_return(uuid, boolean)',
    'refund_return(uuid, text, numeric)',
    'refund_cancelled_order(uuid, text, numeric)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ── public policy, so the app can explain it before the customer asks ──────
create or replace function public.return_policy()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'window_days', return_window_days,
    'changed_mind_fee_egp', return_shipping_fee_egp
  )
  from public.platform_settings
  limit 1;
$$;

revoke all on function public.return_policy() from public;
grant execute on function public.return_policy() to anon, authenticated;
