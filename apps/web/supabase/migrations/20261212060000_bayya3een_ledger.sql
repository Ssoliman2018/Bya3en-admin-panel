/*
 * Bayya3een | بياعين — Money ledger, first entries (Phase 1, step 6)
 *
 * Every money event of an order writes one balanced entry (debits = credits)
 * into an add-only ledger. Nothing is ever changed or deleted: a mistake is
 * fixed by a reversing entry (phase 4 adds the screen for that).
 *
 * Entries are written by triggers on orders and order_returns, so every path
 * that changes an order (admin actions, the expiry job, future screens)
 * posts the same way. Each event posts once per order (or per return).
 *
 *   payment_received      payment confirmed     Dr cash          Cr customer_deposits
 *   order_delivered       order delivered       Dr customer_deposits
 *                                               Cr merchant_payable (merchant's price per merchant)
 *                                               Cr marketplace_fee  (Bayya3een's margin on merchant items)
 *                                               Cr sales_own        (Bayya3een's own products)
 *                                               Cr service_fee_income, shipping_income
 *   order_cancelled_paid  paid order cancelled  Dr customer_deposits  Cr refunds_payable
 *   order_refunded        that refund sent      Dr refunds_payable    Cr cash
 *   return_received       return arrived        Dr the same accounts as delivery, for the returned items
 *                                               Cr refunds_payable, return_fee_income
 *   return_refunded       return refund sent    Dr refunds_payable    Cr cash
 *
 * Decision (2026-12-13): when a merchant's item comes back for a fault
 * (defective, wrong, damaged) and the customer gets the shipping back, the
 * merchant pays that shipping: it is taken from merchant_payable. For
 * Bayya3een's own items the shipping income is reversed.
 *
 * Only orders from the real flow post: the delivery, cancel and refund
 * entries need a payment_received entry first, so demo orders never touch
 * the ledger. Bayya3een's cost of goods is not booked yet (no cost price).
 */

-- ── accounts ──────────────────────────────────────────────────────────────
create table if not exists public.ledger_accounts (
  code text primary key,
  name_ar text not null,
  kind text not null check (kind in ('asset', 'liability', 'revenue', 'expense')),
  sort_order int not null default 0
);

insert into public.ledger_accounts (code, name_ar, kind, sort_order) values
  ('cash_instapay', 'حساب إنستاباي', 'asset', 10),
  ('cash_wallet', 'المحفظة', 'asset', 20),
  ('customer_deposits', 'فلوس عملاء لطلبات لسه ما اتسلّمتش', 'liability', 30),
  ('refunds_payable', 'فلوس لازم ترجع للعملاء', 'liability', 40),
  ('merchant_payable', 'مستحقات التجار', 'liability', 50),
  ('affiliate_payable', 'عمولات البيّاعين', 'liability', 60),
  ('sales_own', 'مبيعات منتجات بياعين', 'revenue', 70),
  ('marketplace_fee', 'رسوم السوق من التجار', 'revenue', 80),
  ('service_fee_income', 'رسوم الخدمة', 'revenue', 90),
  ('shipping_income', 'إيراد الشحن', 'revenue', 100),
  ('return_fee_income', 'شحن المرتجع على العميل', 'revenue', 110)
on conflict (code) do update set name_ar = excluded.name_ar, kind = excluded.kind, sort_order = excluded.sort_order;

-- ── entries and lines ─────────────────────────────────────────────────────
create sequence if not exists public.ledger_entry_seq start 100001;

create table if not exists public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('JE-' || nextval('public.ledger_entry_seq')),
  kind text not null check (kind in (
    'payment_received', 'order_delivered', 'order_cancelled_paid', 'order_refunded',
    'return_received', 'return_refunded', 'reversal'
  )),
  order_id uuid references public.orders (id) on delete restrict,
  return_id uuid references public.order_returns (id) on delete restrict,
  reverses_id uuid references public.ledger_entries (id) on delete restrict,
  memo text,
  posted_at timestamptz not null default now(),
  posted_by uuid references auth.users (id) on delete set null,
  posted_by_name text
);

-- One entry per event per order (per return for return events).
create unique index if not exists ledger_entries_once
  on public.ledger_entries (kind, coalesce(return_id, order_id))
  where kind <> 'reversal';
create unique index if not exists ledger_entries_reversed_once
  on public.ledger_entries (reverses_id) where reverses_id is not null;
create index if not exists ledger_entries_order_idx on public.ledger_entries (order_id);
create index if not exists ledger_entries_posted_idx on public.ledger_entries (posted_at desc);

create table if not exists public.ledger_lines (
  id bigserial primary key,
  entry_id uuid not null references public.ledger_entries (id) on delete restrict,
  account text not null references public.ledger_accounts (code),
  merchant_id uuid references public.merchants (id) on delete restrict,
  debit numeric(14, 2) not null default 0 check (debit >= 0),
  credit numeric(14, 2) not null default 0 check (credit >= 0),
  constraint ledger_lines_one_side check ((debit > 0) <> (credit > 0)),
  constraint ledger_lines_merchant check ((account = 'merchant_payable') = (merchant_id is not null))
);

create index if not exists ledger_lines_entry_idx on public.ledger_lines (entry_id);
create index if not exists ledger_lines_account_idx on public.ledger_lines (account, merchant_id);

-- ── add-only ──────────────────────────────────────────────────────────────
create or replace function public.ledger_append_only()
returns trigger
language plpgsql
as $$
begin
  raise exception 'ledger_append_only' using errcode = 'P0001',
    hint = 'Fix a ledger mistake with a reversing entry.';
end;
$$;

drop trigger if exists ledger_entries_append_only on public.ledger_entries;
create trigger ledger_entries_append_only
  before update or delete on public.ledger_entries
  for each row execute function public.ledger_append_only();

drop trigger if exists ledger_lines_append_only on public.ledger_lines;
create trigger ledger_lines_append_only
  before update or delete on public.ledger_lines
  for each row execute function public.ledger_append_only();

-- Checked at commit, so an entry and its lines are written together.
create or replace function public.ledger_check_balanced()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_debit numeric;
  v_credit numeric;
  v_count int;
begin
  select coalesce(sum(debit), 0), coalesce(sum(credit), 0), count(*)
    into v_debit, v_credit, v_count
    from public.ledger_lines where entry_id = new.entry_id;
  if v_count < 2 or v_debit <> v_credit then
    raise exception 'ledger_unbalanced' using errcode = 'P0001',
      detail = format('entry %s: debit %s, credit %s, lines %s', new.entry_id, v_debit, v_credit, v_count);
  end if;
  return null;
end;
$$;

drop trigger if exists ledger_lines_balanced on public.ledger_lines;
create constraint trigger ledger_lines_balanced
  after insert on public.ledger_lines
  deferrable initially deferred
  for each row execute function public.ledger_check_balanced();

-- ── reading ───────────────────────────────────────────────────────────────
alter table public.ledger_accounts enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.ledger_lines enable row level security;

revoke all on public.ledger_accounts, public.ledger_entries, public.ledger_lines from anon, authenticated;
revoke all on sequence public.ledger_entry_seq, public.ledger_lines_id_seq from anon, authenticated;
grant select on public.ledger_accounts, public.ledger_entries, public.ledger_lines to authenticated;

create or replace function public.ledger_can_read()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_super_admin() or public.admin_section_access('finance') in ('view', 'edit');
$$;

revoke all on function public.ledger_can_read() from public, anon;
grant execute on function public.ledger_can_read() to authenticated;

drop policy if exists ledger_accounts_read on public.ledger_accounts;
create policy ledger_accounts_read on public.ledger_accounts
  for select to authenticated using (public.ledger_can_read());
drop policy if exists ledger_entries_read on public.ledger_entries;
create policy ledger_entries_read on public.ledger_entries
  for select to authenticated using (public.ledger_can_read());
drop policy if exists ledger_lines_read on public.ledger_lines;
create policy ledger_lines_read on public.ledger_lines
  for select to authenticated using (public.ledger_can_read());

-- Balance of every account (merchant_payable per merchant). Positive means
-- the account's normal side: debit for assets and expenses, credit otherwise.
create or replace view public.ledger_balances
with (security_invoker = true) as
select a.code as account,
       a.name_ar,
       a.kind,
       a.sort_order,
       l.merchant_id,
       m.store_name as merchant_name,
       case when a.kind in ('asset', 'expense')
            then coalesce(sum(l.debit - l.credit), 0)
            else coalesce(sum(l.credit - l.debit), 0) end as balance_egp,
       coalesce(sum(l.debit), 0) as debit_egp,
       coalesce(sum(l.credit), 0) as credit_egp
  from public.ledger_accounts a
  left join public.ledger_lines l on l.account = a.code
  left join public.merchants m on m.id = l.merchant_id
 group by a.code, a.name_ar, a.kind, a.sort_order, l.merchant_id, m.store_name;

revoke all on public.ledger_balances from anon, authenticated;
grant select on public.ledger_balances to authenticated;

-- ── posting ───────────────────────────────────────────────────────────────
/*
 * p_lines: [{"account": "...", "merchant_id": uuid|null, "debit": n} or {"credit": n}].
 * Lines on the same account, merchant and side are added up; zero lines are
 * dropped. Returns the entry id, or null when the event was already posted
 * or has no money in it.
 */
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
           'account', g.account, 'merchant_id', g.merchant_id, 'debit', g.debit, 'credit', g.credit)
           order by (g.debit > 0) desc, g.account), '[]'::jsonb),
         coalesce(sum(g.debit), 0), coalesce(sum(g.credit), 0)
    into v_lines, v_debit, v_credit
    from (
      select x.account, x.merchant_id,
             round(sum(coalesce(x.debit, 0)), 2) as debit,
             round(sum(coalesce(x.credit, 0)), 2) as credit
        from jsonb_to_recordset(p_lines) as x(account text, merchant_id uuid, debit numeric, credit numeric)
       group by x.account, x.merchant_id, (coalesce(x.debit, 0) > 0)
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

  insert into public.ledger_lines (entry_id, account, merchant_id, debit, credit)
  select v_id, x.account, x.merchant_id, x.debit, x.credit
    from jsonb_to_recordset(v_lines) as x(account text, merchant_id uuid, debit numeric, credit numeric);

  return v_id;
end;
$$;

revoke all on function public.ledger_post(text, uuid, uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.ledger_cash_account(p_method text)
returns text
language sql
immutable
as $$
  select case p_method when 'instapay' then 'cash_instapay' when 'wallet' then 'cash_wallet' end;
$$;

-- Whose money is each item line: the merchant's price goes to the merchant,
-- the rest is Bayya3een's margin; Bayya3een's own items are all sales.
create or replace function public.ledger_item_lines(p_item public.order_items, p_qty int, p_side text)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_amount numeric := p_item.unit_price_egp * p_qty;
  v_merchant numeric;
begin
  if p_item.owner_type = 'merchant' and p_item.merchant_id is not null then
    v_merchant := least(coalesce(p_item.seller_price_egp, p_item.unit_price_egp), p_item.unit_price_egp) * p_qty;
    return jsonb_build_array(
      jsonb_build_object('account', 'merchant_payable', 'merchant_id', p_item.merchant_id, p_side, v_merchant),
      jsonb_build_object('account', 'marketplace_fee', p_side, v_amount - v_merchant)
    );
  end if;
  return jsonb_build_array(jsonb_build_object('account', 'sales_own', p_side, v_amount));
end;
$$;

revoke all on function public.ledger_item_lines(public.order_items, int, text) from public, anon, authenticated;

create or replace function public.ledger_has_payment(p_order_id uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (select 1 from public.ledger_entries where kind = 'payment_received' and order_id = p_order_id);
$$;

revoke all on function public.ledger_has_payment(uuid) from public, anon, authenticated;

-- ── order events ──────────────────────────────────────────────────────────
create or replace function public.ledger_on_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cash text := public.ledger_cash_account(new.payment_method::text);
  v_lines jsonb;
  v_item public.order_items;
begin
  -- payment confirmed
  if new.payment_status = 'paid' and old.payment_status is distinct from 'paid'
     and old.payment_status in ('awaiting', 'submitted', 'expired') and v_cash is not null then
    perform public.ledger_post('payment_received', new.id, null,
      format('دفع الطلب %s · %s', new.code, coalesce(new.payment_reference, '')),
      jsonb_build_array(
        jsonb_build_object('account', v_cash, 'debit', new.total_egp),
        jsonb_build_object('account', 'customer_deposits', 'credit', new.total_egp)
      ));
  end if;

  if not public.ledger_has_payment(new.id) then
    return null;
  end if;

  -- delivered: the money is split between merchants and Bayya3een
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    v_lines := jsonb_build_array(
      jsonb_build_object('account', 'customer_deposits', 'debit', new.total_egp),
      jsonb_build_object('account', 'service_fee_income', 'credit', new.service_fee_egp),
      jsonb_build_object('account', 'shipping_income', 'credit', new.shipping_fee_egp)
    );
    for v_item in select * from public.order_items where order_id = new.id loop
      v_lines := v_lines || public.ledger_item_lines(v_item, v_item.qty, 'credit');
    end loop;
    perform public.ledger_post('order_delivered', new.id, null,
      format('تسليم الطلب %s', new.code), v_lines);
  end if;

  -- a paid order was cancelled before delivery: the money is owed back
  if new.payment_status = 'refund_due' and old.payment_status = 'paid' then
    perform public.ledger_post('order_cancelled_paid', new.id, null,
      format('إلغاء الطلب %s بعد الدفع', new.code),
      jsonb_build_array(
        jsonb_build_object('account', 'customer_deposits', 'debit', new.total_egp),
        jsonb_build_object('account', 'refunds_payable', 'credit', new.total_egp)
      ));
  end if;

  -- that money was sent back
  if new.payment_status = 'refunded' and old.payment_status = 'refund_due' and v_cash is not null then
    perform public.ledger_post('order_refunded', new.id, null,
      format('رد فلوس الطلب %s · %s', new.code, coalesce(new.refund_reference, '')),
      jsonb_build_array(
        jsonb_build_object('account', 'refunds_payable', 'debit', new.total_egp),
        jsonb_build_object('account', v_cash, 'credit', new.total_egp)
      ));
  end if;

  return null;
end;
$$;

revoke all on function public.ledger_on_order() from public, anon, authenticated;

drop trigger if exists orders_ledger on public.orders;
create trigger orders_ledger
  after update of status, payment_status on public.orders
  for each row execute function public.ledger_on_order();

-- ── return events ─────────────────────────────────────────────────────────
create or replace function public.ledger_on_return()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_item public.order_items;
  v_ri record;
  v_lines jsonb;
  v_amount numeric;
  v_share numeric;
  v_left numeric;
  v_n int;
  v_i int := 0;
  v_cash text := public.ledger_cash_account(new.refund_method::text);
begin
  select * into v_order from public.orders where id = new.order_id;
  if not exists (select 1 from public.ledger_entries where kind = 'order_delivered' and order_id = new.order_id) then
    return null;
  end if;

  -- the items arrived back: undo their part of the delivery split
  if new.status = 'received' and old.status is distinct from 'received' then
    v_lines := jsonb_build_array(
      jsonb_build_object('account', 'service_fee_income', 'debit', new.service_fee_refund_egp),
      jsonb_build_object('account', 'refunds_payable', 'credit', new.refund_egp),
      jsonb_build_object('account', 'return_fee_income', 'credit', new.return_fee_egp)
    );
    v_left := new.shipping_refund_egp;
    select count(*) into v_n from public.order_return_items where return_id = new.id;

    for v_ri in
      select ri.qty, ri.unit_price_egp, oi as item
        from public.order_return_items ri
        join public.order_items oi on oi.id = ri.order_item_id
       where ri.return_id = new.id
       order by ri.order_item_id
    loop
      v_i := v_i + 1;
      v_item := v_ri.item;
      v_lines := v_lines || public.ledger_item_lines(v_item, v_ri.qty, 'debit');

      -- refunded shipping, shared by value: the merchant pays its part
      if new.shipping_refund_egp > 0 then
        v_amount := v_ri.unit_price_egp * v_ri.qty;
        v_share := case when v_i = v_n then v_left
                        when new.items_egp > 0 then round(new.shipping_refund_egp * v_amount / new.items_egp, 2)
                        else 0 end;
        v_left := v_left - v_share;
        if v_item.owner_type = 'merchant' and v_item.merchant_id is not null then
          v_lines := v_lines || jsonb_build_object('account', 'merchant_payable', 'merchant_id', v_item.merchant_id, 'debit', v_share);
        else
          v_lines := v_lines || jsonb_build_object('account', 'shipping_income', 'debit', v_share);
        end if;
      end if;
    end loop;

    perform public.ledger_post('return_received', new.order_id, new.id,
      format('المرتجع %s من الطلب %s وصل', new.code, v_order.code), v_lines);
  end if;

  -- the refund was sent
  if new.status = 'refunded' and old.status is distinct from 'refunded' and v_cash is not null then
    perform public.ledger_post('return_refunded', new.order_id, new.id,
      format('رد فلوس المرتجع %s · %s', new.code, coalesce(new.refund_reference, '')),
      jsonb_build_array(
        jsonb_build_object('account', 'refunds_payable', 'debit', new.refund_egp),
        jsonb_build_object('account', v_cash, 'credit', new.refund_egp)
      ));
  end if;

  return null;
end;
$$;

revoke all on function public.ledger_on_return() from public, anon, authenticated;

drop trigger if exists order_returns_ledger on public.order_returns;
create trigger order_returns_ledger
  after update of status on public.order_returns
  for each row execute function public.ledger_on_return();
