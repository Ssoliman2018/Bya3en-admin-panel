-- Phase 3 · step 4: the life of an affiliate commission, and its place in the ledger.
--
--   pending    the order was placed through the affiliate's link
--   confirmed  the order was delivered; the commission is owed (ledger: Cr affiliate_payable)
--   available  the return window + 7 days passed with no open return: it can be withdrawn
--   cancelled  the order was cancelled before delivery
--   reversed   every piece of the line came back
--
-- A partial return lowers the commission by the returned pieces (ledger: Dr affiliate_payable). When the
-- commission was already withdrawn, the affiliate's balance goes below zero and the next commissions pay it
-- back first (decision 2026-12-11: deducted from future commissions).
--
-- In the delivery entry the affiliate's share comes out of Bayya3een's margin on the merchant item
-- (marketplace_fee); the merchant's money does not change.

-- 1) Ledger lines per affiliate --------------------------------------------------------------------------------
alter table public.ledger_lines
  add column if not exists affiliate_id uuid references public.affiliates (id) on delete restrict;

alter table public.ledger_lines drop constraint if exists ledger_lines_affiliate;
alter table public.ledger_lines
  add constraint ledger_lines_affiliate check ((account = 'affiliate_payable') = (affiliate_id is not null));

create index if not exists ledger_lines_affiliate_idx on public.ledger_lines (affiliate_id) where affiliate_id is not null;

alter table public.ledger_entries drop constraint if exists ledger_entries_kind_check;
alter table public.ledger_entries add constraint ledger_entries_kind_check check (kind in (
  'payment_received', 'order_delivered', 'order_cancelled_paid', 'order_refunded',
  'return_received', 'return_refunded', 'merchant_payout', 'affiliate_payout', 'reversal'
));

-- Same as before, with affiliate_id kept on each line.
create or replace function public.ledger_post(
  p_kind text,
  p_order_id uuid,
  p_return_id uuid,
  p_memo text,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_lines jsonb;
  v_debit numeric;
  v_credit numeric;
begin
  if exists (
    select 1 from public.ledger_entries
     where kind = p_kind and coalesce(return_id, order_id) = coalesce(p_return_id, p_order_id)
  ) then
    return null;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'account', g.account, 'merchant_id', g.merchant_id, 'affiliate_id', g.affiliate_id,
           'debit', g.debit, 'credit', g.credit)
           order by (g.debit > 0) desc, g.account), '[]'::jsonb),
         coalesce(sum(g.debit), 0), coalesce(sum(g.credit), 0)
    into v_lines, v_debit, v_credit
    from (
      select x.account, x.merchant_id, x.affiliate_id,
             round(sum(coalesce(x.debit, 0)), 2) as debit,
             round(sum(coalesce(x.credit, 0)), 2) as credit
        from jsonb_to_recordset(p_lines)
             as x(account text, merchant_id uuid, affiliate_id uuid, debit numeric, credit numeric)
       group by x.account, x.merchant_id, x.affiliate_id, (coalesce(x.debit, 0) > 0)
    ) g
   where g.debit <> 0 or g.credit <> 0;

  if exists (
    select 1 from jsonb_to_recordset(v_lines) as x(debit numeric, credit numeric)
     where x.debit < 0 or x.credit < 0
  ) then
    raise exception 'ledger_negative_line' using errcode = 'P0001', detail = p_kind;
  end if;
  if v_debit = 0 then
    return null;
  end if;
  if v_debit <> v_credit then
    raise exception 'ledger_unbalanced' using errcode = 'P0001',
      detail = format('%s order %s: debit %s, credit %s', p_kind, p_order_id, v_debit, v_credit);
  end if;

  insert into public.ledger_entries (kind, order_id, return_id, memo, posted_by, posted_by_name)
  values (p_kind, p_order_id, p_return_id, p_memo, auth.uid(), coalesce(public.admin_name(), 'النظام'))
  returning id into v_id;

  insert into public.ledger_lines (entry_id, account, merchant_id, affiliate_id, debit, credit)
  select v_id, x.account, x.merchant_id, x.affiliate_id, x.debit, x.credit
    from jsonb_to_recordset(v_lines)
         as x(account text, merchant_id uuid, affiliate_id uuid, debit numeric, credit numeric);

  return v_id;
end;
$$;

revoke all on function public.ledger_post(text, uuid, uuid, text, jsonb) from public, anon, authenticated;

-- The merchant's price goes to the merchant, the affiliate's commission to the affiliate, the rest is
-- Bayya3een's margin; Bayya3een's own items are all sales.
create or replace function public.ledger_item_lines(p_item public.order_items, p_qty int, p_side text)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_amount numeric := p_item.unit_price_egp * p_qty;
  v_merchant numeric;
  v_affiliate numeric := 0;
begin
  if p_item.owner_type = 'merchant' and p_item.merchant_id is not null then
    v_merchant := least(coalesce(p_item.seller_price_egp, p_item.unit_price_egp), p_item.unit_price_egp) * p_qty;
    if p_item.affiliate_id is not null and coalesce(p_item.commission_egp, 0) > 0 and p_item.qty > 0 then
      v_affiliate := least(round(p_item.commission_egp * p_qty / p_item.qty, 2), v_amount - v_merchant);
    end if;
    return jsonb_build_array(
      jsonb_build_object('account', 'merchant_payable', 'merchant_id', p_item.merchant_id, p_side, v_merchant),
      jsonb_build_object('account', 'affiliate_payable', 'affiliate_id', p_item.affiliate_id, p_side, v_affiliate),
      jsonb_build_object('account', 'marketplace_fee', p_side, v_amount - v_merchant - v_affiliate)
    );
  end if;
  return jsonb_build_array(jsonb_build_object('account', 'sales_own', p_side, v_amount));
end;
$$;

revoke all on function public.ledger_item_lines(public.order_items, int, text) from public, anon, authenticated;

-- 2) Statuses --------------------------------------------------------------------------------------------------
alter table public.affiliate_commissions drop constraint if exists affiliate_commissions_status_check;
alter table public.affiliate_commissions add constraint affiliate_commissions_status_check
  check (status in ('pending', 'confirmed', 'available', 'cancelled', 'reversed'));
alter table public.affiliate_commissions drop constraint if exists affiliate_commissions_returned_fits;
alter table public.affiliate_commissions add constraint affiliate_commissions_returned_fits check (returned_qty <= qty);

comment on table public.affiliate_commissions is
  'One commission per order line from an affiliate link. pending → confirmed (delivered) → available (returns window + 7 days); or cancelled (order cancelled) / reversed (all returned). Returned pieces lower it.';

-- What the commission is worth now: the pieces that were not returned.
create or replace function public.commission_value(p_c public.affiliate_commissions)
returns numeric
language sql
immutable
as $$
  select case when p_c.status in ('cancelled', 'reversed') then 0
              else p_c.unit_commission_egp * (p_c.qty - p_c.returned_qty) end;
$$;

-- Days after delivery before a commission can be withdrawn: the return window + 7, and at least hold_days.
create or replace function public.commission_hold_days()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select greatest(
    coalesce((select s.hold_days from public.commission_settings s where s.id = 'default'), 21),
    coalesce((select ps.return_window_days from public.platform_settings ps limit 1), 14) + 7
  );
$$;

-- 3) Following the order ---------------------------------------------------------------------------------------
create or replace function public.commissions_on_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    update public.affiliate_commissions c
       set status = 'confirmed',
           confirmed_at = now(),
           available_at = coalesce(new.delivered_at, now()) + make_interval(days => public.commission_hold_days())
     where c.order_id = new.id and c.status = 'pending';
  elsif new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update public.affiliate_commissions c
       set status = 'cancelled', closed_at = now(), note = 'الطلب اتلغى قبل التسليم'
     where c.order_id = new.id and c.status = 'pending';
  end if;
  return null;
end;
$$;

revoke all on function public.commissions_on_order() from public, anon, authenticated;

drop trigger if exists orders_commissions on public.orders;
create trigger orders_commissions
  after update of status on public.orders
  for each row execute function public.commissions_on_order();

-- Returned pieces come off the commission when the return arrives.
create or replace function public.commissions_on_return()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'received' and old.status is distinct from 'received' then
    update public.affiliate_commissions c
       set returned_qty = least(c.qty, c.returned_qty + ri.qty),
           status = case when least(c.qty, c.returned_qty + ri.qty) = c.qty then 'reversed' else c.status end,
           closed_at = case when least(c.qty, c.returned_qty + ri.qty) = c.qty then now() else c.closed_at end,
           note = case when c.status = 'available' then 'مرتجع بعد ما العمولة بقت متاحة: بيتخصم من الجاي'
                       else 'مرتجع' end
      from public.order_return_items ri
     where ri.return_id = new.id and ri.order_item_id = c.order_item_id
       and c.status in ('pending', 'confirmed', 'available');
  end if;
  return null;
end;
$$;

revoke all on function public.commissions_on_return() from public, anon, authenticated;

drop trigger if exists order_returns_commissions on public.order_returns;
create trigger order_returns_commissions
  after update of status on public.order_returns
  for each row execute function public.commissions_on_return();

-- 4) Becoming available ----------------------------------------------------------------------------------------
-- Run every hour, and before reading a balance. A line with an open return waits for it.
create or replace function public.release_affiliate_commissions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.affiliate_commissions c
     set status = 'available'
   where c.status = 'confirmed'
     and c.available_at <= now()
     and not exists (
       select 1 from public.order_return_items ri
         join public.order_returns r on r.id = ri.return_id
        where ri.order_item_id = c.order_item_id and r.status in ('requested', 'approved')
     );
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.release_affiliate_commissions() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'bayya3een-release-commissions';
    perform cron.schedule('bayya3een-release-commissions', '20 * * * *', 'select public.release_affiliate_commissions()');
  end if;
end;
$$;

-- 5) Balance ---------------------------------------------------------------------------------------------------
-- balance = available commissions − withdrawals (sent or waiting). Below zero after a late return.
create or replace function public.affiliate_balance(p_affiliate uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with c as (
    select
      coalesce(sum(public.commission_value(x)) filter (where x.status = 'pending'), 0) as pending,
      coalesce(sum(public.commission_value(x)) filter (where x.status = 'confirmed'), 0) as confirmed,
      coalesce(sum(public.commission_value(x)) filter (where x.status = 'available'), 0) as available,
      min(x.available_at) filter (where x.status = 'confirmed') as next_at
      from public.affiliate_commissions x
     where x.affiliate_id = p_affiliate
  ),
  w as (
    select coalesce(sum(amount_egp) filter (where status = 'withdrawn'), 0) as withdrawn,
           coalesce(sum(amount_egp) filter (where status = 'pending'), 0) as requested
      from public.affiliate_withdrawals
     where affiliate_id = p_affiliate
  )
  select jsonb_build_object(
    'pending', c.pending,
    'confirmed', c.confirmed,
    'nextAvailableAt', c.next_at,
    'earned', c.available,
    'withdrawn', w.withdrawn,
    'requested', w.requested,
    'balance', c.available - w.withdrawn - w.requested,
    'minWithdraw', coalesce((select s.min_withdraw_egp from public.commission_settings s where s.id = 'default'), 200),
    'holdDays', public.commission_hold_days()
  )
  from c, w;
$$;

revoke all on function public.affiliate_balance(uuid) from public, anon, authenticated;

create or replace function public.my_affiliate_balance()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := public.require_affiliate_id();
begin
  perform public.release_affiliate_commissions();
  return public.affiliate_balance(v_id);
end;
$$;

revoke all on function public.my_affiliate_balance() from public, anon;
grant execute on function public.my_affiliate_balance() to authenticated;

-- The affiliate's commissions. Only the product and the customer's governorate, nothing about the customer.
create or replace function public.my_affiliate_commissions(p_limit integer default 50, p_before timestamptz default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(x order by x ->> 'createdAt' desc), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'id', c.id,
        'status', c.status,
        'productName', oi.product_name_ar,
        'options', oi.options_ar,
        'qty', c.qty,
        'returnedQty', c.returned_qty,
        'pct', c.affiliate_pct,
        'amount', public.commission_value(c),
        'originalAmount', c.amount_egp,
        'governorate', o.governorate,
        'channel', l.channel,
        'createdAt', c.created_at,
        'confirmedAt', c.confirmed_at,
        'availableAt', c.available_at,
        'note', c.note
      ) as x
        from public.affiliate_commissions c
        join public.order_items oi on oi.id = c.order_item_id
        join public.orders o on o.id = c.order_id
        left join public.affiliate_links l on l.id = c.link_id
       where c.affiliate_id = public.require_affiliate_id()
         and (p_before is null or c.created_at < p_before)
       order by c.created_at desc
       limit least(greatest(coalesce(p_limit, 50), 1), 200)
    ) t;
$$;

revoke all on function public.my_affiliate_commissions(integer, timestamptz) from public, anon;
grant execute on function public.my_affiliate_commissions(integer, timestamptz) to authenticated;
