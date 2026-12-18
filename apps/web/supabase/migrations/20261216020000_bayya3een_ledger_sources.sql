-- Phase 4 · step 1: the ledger records everything that moves money, not only orders.
--
-- * Subscription payments (merchants and affiliates) are income: Dr cash / Cr subscription_income when a
--   payment is paid, and the reverse when it is refunded.
-- * Bayya3een's own products: the cost is kept on the order line when it is sold, and delivery moves that
--   cost from inventory to cost of goods sold. A return that goes back on the shelf moves it back. Buying
--   stock is recorded from the expenses page (step 2) as Dr inventory / Cr cash.
-- * Entries that do not come from an order point at their source (source_type, source_id), once per kind.

-- 1) Accounts --------------------------------------------------------------------------------------------------
insert into public.ledger_accounts (code, name_ar, kind, sort_order) values
  ('inventory', 'مخزون منتجات بياعين', 'asset', 25),
  ('subscription_income', 'اشتراكات التجار والبيّاعين', 'revenue', 115),
  ('cost_of_goods', 'تكلفة منتجات بياعين المبيعة', 'expense', 200)
on conflict (code) do update set name_ar = excluded.name_ar, kind = excluded.kind, sort_order = excluded.sort_order;

-- 2) Sources other than orders --------------------------------------------------------------------------------
alter table public.ledger_entries
  add column if not exists source_type text,
  add column if not exists source_id uuid;

alter table public.ledger_entries drop constraint if exists ledger_entries_source_check;
alter table public.ledger_entries add constraint ledger_entries_source_check
  check ((source_type is null) = (source_id is null));

create unique index if not exists ledger_entries_source_once
  on public.ledger_entries (kind, source_id) where source_id is not null;

alter table public.ledger_entries drop constraint if exists ledger_entries_kind_check;
alter table public.ledger_entries add constraint ledger_entries_kind_check check (kind in (
  'payment_received', 'order_delivered', 'order_cancelled_paid', 'order_refunded', 'return_received',
  'return_refunded', 'merchant_payout', 'affiliate_payout', 'reversal', 'commission_voided',
  'goods_cost', 'goods_cost_return', 'subscription_paid', 'subscription_refunded'
));

-- 3) One writer for every entry ---------------------------------------------------------------------------------
-- Checks the lines (no negatives, debit = credit, grouped per account and party) and writes the entry.
-- Returns null when there is nothing to write. Callers decide when an entry already exists.
create or replace function public.ledger_write(
  p_kind text,
  p_memo text,
  p_lines jsonb,
  p_order_id uuid default null,
  p_return_id uuid default null,
  p_source_type text default null,
  p_source_id uuid default null,
  p_reverses_id uuid default null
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
      detail = format('%s: debit %s, credit %s', p_kind, v_debit, v_credit);
  end if;

  insert into public.ledger_entries (kind, order_id, return_id, source_type, source_id, reverses_id, memo, posted_by, posted_by_name)
  values (p_kind, p_order_id, p_return_id, p_source_type, p_source_id, p_reverses_id, p_memo, auth.uid(),
          coalesce(public.admin_name(), 'النظام'))
  returning id into v_id;

  insert into public.ledger_lines (entry_id, account, merchant_id, affiliate_id, debit, credit)
  select v_id, x.account, x.merchant_id, x.affiliate_id, x.debit, x.credit
    from jsonb_to_recordset(v_lines)
         as x(account text, merchant_id uuid, affiliate_id uuid, debit numeric, credit numeric);

  return v_id;
end;
$$;

revoke all on function public.ledger_write(text, text, jsonb, uuid, uuid, text, uuid, uuid) from public, anon, authenticated;

-- Order and return events: once per event per order (per return for return events), as before.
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
begin
  if exists (
    select 1 from public.ledger_entries
     where kind = p_kind and coalesce(return_id, order_id) = coalesce(p_return_id, p_order_id)
  ) then
    return null;
  end if;
  return public.ledger_write(p_kind, p_memo, p_lines, p_order_id, p_return_id);
end;
$$;

revoke all on function public.ledger_post(text, uuid, uuid, text, jsonb) from public, anon, authenticated;

-- Other sources: once per kind per source.
create or replace function public.ledger_post_source(
  p_kind text,
  p_source_type text,
  p_source_id uuid,
  p_memo text,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.ledger_entries where kind = p_kind and source_id = p_source_id) then
    return null;
  end if;
  return public.ledger_write(p_kind, p_memo, p_lines, null, null, p_source_type, p_source_id);
end;
$$;

revoke all on function public.ledger_post_source(text, text, uuid, text, jsonb) from public, anon, authenticated;

-- Payment methods as the apps store them: ip / vf (subscriptions), instapay / wallet (orders).
create or replace function public.ledger_cash_account(p_method text)
returns text
language sql
immutable
as $$
  select case p_method when 'instapay' then 'cash_instapay' when 'ip' then 'cash_instapay'
                       when 'wallet' then 'cash_wallet' when 'vf' then 'cash_wallet' end;
$$;

-- 4) Subscriptions ---------------------------------------------------------------------------------------------
-- Card and Fawry are left from the prototype (all payment is InstaPay or wallet): they have no cash account
-- here and are not posted.
create or replace function public.ledger_on_subscription_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cash text := public.ledger_cash_account(new.method);
  v_who text := case new.party_type::text when 'merchant' then 'تاجر' else 'بيّاع' end;
begin
  if v_cash is null or coalesce(new.amount_egp, 0) <= 0 then
    return null;
  end if;

  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    perform public.ledger_post_source('subscription_paid', 'subscription_payment', new.id,
      format('اشتراك %s %s · %s · %s', v_who, coalesce(new.owner_name, new.owner_code), new.package_name, new.invoice_code),
      jsonb_build_array(
        jsonb_build_object('account', v_cash, 'debit', new.amount_egp),
        jsonb_build_object('account', 'subscription_income', 'credit', new.amount_egp)
      ));
  end if;

  -- Only a payment that reached the ledger is taken back out of it.
  if tg_op = 'UPDATE' and new.status = 'refunded' and old.status is distinct from 'refunded'
     and exists (select 1 from public.ledger_entries e where e.kind = 'subscription_paid' and e.source_id = new.id) then
    perform public.ledger_post_source('subscription_refunded', 'subscription_payment', new.id,
      format('استرداد اشتراك %s %s · %s', v_who, coalesce(new.owner_name, new.owner_code), new.invoice_code),
      jsonb_build_array(
        jsonb_build_object('account', 'subscription_income', 'debit', new.amount_egp),
        jsonb_build_object('account', v_cash, 'credit', new.amount_egp)
      ));
  end if;
  return null;
end;
$$;

revoke all on function public.ledger_on_subscription_payment() from public, anon, authenticated;

drop trigger if exists subscription_payments_ledger on public.subscription_payments;
create trigger subscription_payments_ledger
  after insert or update of status on public.subscription_payments
  for each row execute function public.ledger_on_subscription_payment();

-- 5) Cost of Bayya3een's own products ----------------------------------------------------------------------------
alter table public.order_items add column if not exists unit_cost_egp numeric(12, 2);

comment on column public.order_items.unit_cost_egp is
  'Cost of one piece of a Bayya3een product when it was sold (products.cost_egp then). Null for merchant items.';

create or replace function public.order_items_keep_cost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.owner_type = 'bayya3een' and new.unit_cost_egp is null then
    select p.cost_egp into new.unit_cost_egp from public.products p where p.id = new.product_id;
  end if;
  return new;
end;
$$;

revoke all on function public.order_items_keep_cost() from public, anon, authenticated;

drop trigger if exists order_items_cost on public.order_items;
create trigger order_items_cost
  before insert on public.order_items
  for each row execute function public.order_items_keep_cost();

-- Delivered: the cost leaves the inventory.
create or replace function public.ledger_goods_on_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cost numeric;
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    select coalesce(sum(oi.unit_cost_egp * oi.qty), 0) into v_cost
      from public.order_items oi
     where oi.order_id = new.id and oi.owner_type = 'bayya3een' and oi.unit_cost_egp is not null;
    perform public.ledger_post('goods_cost', new.id, null,
      format('تكلفة منتجات بياعين في الطلب %s', new.code),
      jsonb_build_array(
        jsonb_build_object('account', 'cost_of_goods', 'debit', v_cost),
        jsonb_build_object('account', 'inventory', 'credit', v_cost)
      ));
  end if;
  return null;
end;
$$;

revoke all on function public.ledger_goods_on_order() from public, anon, authenticated;

drop trigger if exists orders_goods_cost on public.orders;
create trigger orders_goods_cost
  after update of status on public.orders
  for each row execute function public.ledger_goods_on_order();

-- Returned and put back on the shelf: the cost goes back to the inventory. Not restocked: it stays a cost.
create or replace function public.ledger_goods_on_return()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cost numeric;
  v_code text;
begin
  if new.status = 'received' and old.status is distinct from 'received' and coalesce(new.restocked, false)
     and exists (select 1 from public.ledger_entries e where e.kind = 'goods_cost' and e.order_id = new.order_id) then
    select coalesce(sum(oi.unit_cost_egp * ri.qty), 0) into v_cost
      from public.order_return_items ri
      join public.order_items oi on oi.id = ri.order_item_id
     where ri.return_id = new.id and oi.owner_type = 'bayya3een' and oi.unit_cost_egp is not null;
    select o.code into v_code from public.orders o where o.id = new.order_id;
    perform public.ledger_post('goods_cost_return', new.order_id, new.id,
      format('المرتجع %s من الطلب %s رجع المخزن', new.code, v_code),
      jsonb_build_array(
        jsonb_build_object('account', 'inventory', 'debit', v_cost),
        jsonb_build_object('account', 'cost_of_goods', 'credit', v_cost)
      ));
  end if;
  return null;
end;
$$;

revoke all on function public.ledger_goods_on_return() from public, anon, authenticated;

drop trigger if exists order_returns_goods_cost on public.order_returns;
create trigger order_returns_goods_cost
  after update of status on public.order_returns
  for each row execute function public.ledger_goods_on_return();
