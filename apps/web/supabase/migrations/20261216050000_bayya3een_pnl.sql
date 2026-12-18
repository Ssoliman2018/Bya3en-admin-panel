-- Phase 4 · step 4: profit and performance from the ledger instead of the demo months table.
--
-- Every ledger line becomes a profit-and-loss line by its account:
--   revenue      sales_own, marketplace_fee (already after seller commissions), service_fee_income,
--                shipping_income, return_fee_income, subscription_income      = credit − debit
--   cost         cost_of_goods, opex_*                                          = debit − credit
-- and a few figures that are not profit but explain it, from order entries only:
--   gmv          what customers paid for delivered orders (customer_deposits debit on delivery)
--   returns      what goes back to customers for received returns (refunds_payable credit on return)
--   commission   seller commissions earned (affiliate_payable, net of returns and voided)
--   merchant     the merchants' share (merchant_payable, net of returns)
--   orders       delivered orders (one per order)
-- The month is the entry's day (Cairo). The channel is 'link' when any item of the order came through a seller's
-- link, 'direct' for other orders, and 'none' for what is not an order (subscriptions, expenses).

create or replace function public.finance_can_read_pnl()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.ledger_can_read() or public.admin_section_access('perf') <> 'none';
$$;

revoke all on function public.finance_can_read_pnl() from public, anon;
grant execute on function public.finance_can_read_pnl() to authenticated;

create or replace function public.finance_pnl_lines(p_from date, p_to date)
returns table (
  entry_id uuid,
  entry_code text,
  entry_kind text,
  entry_date date,
  order_id uuid,
  source_type text,
  source_id uuid,
  channel text,
  line text,
  amount numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.finance_can_read_pnl() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  with e as (
    select le.*,
           case
             when le.order_id is null then 'none'
             when exists (select 1 from public.order_items oi where oi.order_id = le.order_id and oi.affiliate_id is not null)
               then 'link'
             else 'direct'
           end as channel
      from public.ledger_entries le
     where le.entry_date between p_from and p_to
  ), l as (
    select e.id, e.code, e.kind, e.entry_date, e.order_id, e.source_type, e.source_id, e.channel,
           ll.account, a.kind as account_kind, ll.debit, ll.credit
      from e
      join public.ledger_lines ll on ll.entry_id = e.id
      join public.ledger_accounts a on a.code = ll.account
  )
  -- profit and loss
  select l.id, l.code, l.kind, l.entry_date, l.order_id, l.source_type, l.source_id, l.channel, l.account,
         case when l.account_kind = 'revenue' then l.credit - l.debit else l.debit - l.credit end
    from l
   where l.account_kind in ('revenue', 'expense')
  union all
  -- what customers paid for delivered orders
  select l.id, l.code, l.kind, l.entry_date, l.order_id, l.source_type, l.source_id, l.channel, 'gmv', l.debit
    from l
   where l.kind = 'order_delivered' and l.account = 'customer_deposits'
  union all
  select l.id, l.code, l.kind, l.entry_date, l.order_id, l.source_type, l.source_id, l.channel, 'returns', l.credit
    from l
   where l.kind = 'return_received' and l.account = 'refunds_payable'
  union all
  select l.id, l.code, l.kind, l.entry_date, l.order_id, l.source_type, l.source_id, l.channel, 'commission',
         l.credit - l.debit
    from l
   where l.account = 'affiliate_payable' and l.kind in ('order_delivered', 'return_received', 'commission_voided')
  union all
  select l.id, l.code, l.kind, l.entry_date, l.order_id, l.source_type, l.source_id, l.channel, 'merchant',
         l.credit - l.debit
    from l
   where l.account = 'merchant_payable' and l.kind in ('order_delivered', 'return_received')
  union all
  select e.id, e.code, e.kind, e.entry_date, e.order_id, e.source_type, e.source_id, e.channel, 'orders', 1::numeric
    from e
   where e.kind = 'order_delivered';
end;
$$;

revoke all on function public.finance_pnl_lines(date, date) from public, anon;
grant execute on function public.finance_pnl_lines(date, date) to authenticated;

-- Totals per month, line and channel.
create or replace function public.finance_pnl(p_from date, p_to date)
returns table (month date, line text, channel text, amount numeric)
language sql
stable
security invoker
set search_path = public
as $$
  select date_trunc('month', x.entry_date)::date, x.line, x.channel, sum(x.amount)
    from public.finance_pnl_lines(p_from, p_to) x
   group by 1, 2, 3
  having sum(x.amount) <> 0
   order by 1, 2, 3;
$$;

grant execute on function public.finance_pnl(date, date) to authenticated;

-- What is behind a number: one row per order (or expense, or subscription payment) with its share of the lines.
-- p_lines: the lines that make the number; a line written '-name' is subtracted.
create or replace function public.finance_pnl_detail(
  p_from date,
  p_to date,
  p_lines text[],
  p_channel text default null
)
returns table (
  ref_type text,
  ref_id uuid,
  ref_code text,
  label text,
  channel text,
  first_date date,
  entries text,
  amount numeric
)
language sql
stable
security definer
set search_path = public
as $$
  with x as (
    -- '-cost_of_goods' subtracts the line, for numbers made of several lines (gross profit = sales − cost).
    select x.entry_id, x.entry_code, x.entry_date, x.order_id, x.source_type, x.source_id, x.channel,
           x.amount * case when w.l like '-%' then -1 else 1 end as amount
      from public.finance_pnl_lines(p_from, p_to) x
      join unnest(p_lines) as w(l) on x.line = ltrim(w.l, '-')
     where p_channel is null or x.channel = p_channel
  ), g as (
    select case when x.order_id is not null then 'order' else coalesce(x.source_type, 'entry') end as ref_type,
           coalesce(x.order_id, x.source_id, x.entry_id) as ref_id,
           min(x.channel) as channel,
           min(x.entry_date) as first_date,
           string_agg(distinct x.entry_code, ' ') as entries,
           sum(x.amount) as amount
      from x
     group by 1, 2
  )
  select g.ref_type, g.ref_id,
         coalesce(o.code, ex.code, sp.invoice_code, le.code),
         coalesce(o.customer_name, ex.description, sp.owner_name || ' · ' || sp.package_name, le.memo),
         g.channel, g.first_date, g.entries, g.amount
    from g
    left join public.orders o on g.ref_type = 'order' and o.id = g.ref_id
    left join public.expenses ex on g.ref_type = 'expense' and ex.id = g.ref_id
    left join public.subscription_payments sp on g.ref_type = 'subscription_payment' and sp.id = g.ref_id
    left join public.ledger_entries le on g.ref_type = 'entry' and le.id = g.ref_id
   where g.amount <> 0
   order by abs(g.amount) desc, g.first_date desc;
$$;

revoke all on function public.finance_pnl_detail(date, date, text[], text) from public, anon;
grant execute on function public.finance_pnl_detail(date, date, text[], text) to authenticated;
