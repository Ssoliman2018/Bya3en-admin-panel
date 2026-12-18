-- Phase 4 · step 2: operating expenses and stock purchases, and correcting them with a reversing entry.
--
-- Finance records what Bayya3een pays (salaries, servers, messages, transfer fees, ...) from InstaPay or the
-- wallet: Dr the expense / Cr cash. Buying stock for Bayya3een's own products is not an expense: it goes to
-- the inventory (Dr inventory / Cr cash) and becomes a cost when the product is delivered (step 1).
-- Nothing is edited or deleted: a mistake is undone by a reversing entry with a reason, and recorded again.
--
-- Every entry also gets the day it belongs to (entry_date, Cairo time), so last month's salary recorded
-- today counts in last month. The month close (step 6) will refuse dates in a closed month.

-- 1) The day an entry belongs to ----------------------------------------------------------------------------------
alter table public.ledger_entries add column if not exists entry_date date;

alter table public.ledger_entries disable trigger ledger_entries_append_only;
update public.ledger_entries set entry_date = (posted_at at time zone 'Africa/Cairo')::date where entry_date is null;
alter table public.ledger_entries enable trigger ledger_entries_append_only;

alter table public.ledger_entries
  alter column entry_date set default ((now() at time zone 'Africa/Cairo')::date),
  alter column entry_date set not null;

create index if not exists ledger_entries_date_idx on public.ledger_entries (entry_date);

-- 2) Accounts ---------------------------------------------------------------------------------------------------
insert into public.ledger_accounts (code, name_ar, kind, sort_order) values
  ('opex_salaries', 'مرتبات', 'expense', 210),
  ('opex_servers', 'سيرفرات وبرامج', 'expense', 220),
  ('opex_messages', 'رسائل وإيميلات', 'expense', 230),
  ('opex_transfer_fees', 'رسوم تحويل وبنوك', 'expense', 240),
  ('opex_marketing', 'تسويق وإعلانات', 'expense', 250),
  ('opex_rent', 'إيجار ومكتب', 'expense', 260),
  ('opex_shipping', 'شحن على بياعين', 'expense', 270),
  ('opex_other', 'مصاريف تانية', 'expense', 290)
on conflict (code) do update set name_ar = excluded.name_ar, kind = excluded.kind, sort_order = excluded.sort_order;

alter table public.ledger_entries drop constraint if exists ledger_entries_kind_check;
alter table public.ledger_entries add constraint ledger_entries_kind_check check (kind in (
  'payment_received', 'order_delivered', 'order_cancelled_paid', 'order_refunded', 'return_received',
  'return_refunded', 'merchant_payout', 'affiliate_payout', 'reversal', 'commission_voided',
  'goods_cost', 'goods_cost_return', 'subscription_paid', 'subscription_refunded', 'expense', 'stock_purchase'
));

-- 3) The writer takes the entry date ---------------------------------------------------------------------------
drop function if exists public.ledger_write(text, text, jsonb, uuid, uuid, text, uuid, uuid);
create function public.ledger_write(
  p_kind text,
  p_memo text,
  p_lines jsonb,
  p_order_id uuid default null,
  p_return_id uuid default null,
  p_source_type text default null,
  p_source_id uuid default null,
  p_reverses_id uuid default null,
  p_entry_date date default null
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

  insert into public.ledger_entries (
    kind, order_id, return_id, source_type, source_id, reverses_id, memo, posted_by, posted_by_name, entry_date
  ) values (
    p_kind, p_order_id, p_return_id, p_source_type, p_source_id, p_reverses_id, p_memo, auth.uid(),
    coalesce(public.admin_name(), 'النظام'), coalesce(p_entry_date, (now() at time zone 'Africa/Cairo')::date)
  )
  returning id into v_id;

  insert into public.ledger_lines (entry_id, account, merchant_id, affiliate_id, debit, credit)
  select v_id, x.account, x.merchant_id, x.affiliate_id, x.debit, x.credit
    from jsonb_to_recordset(v_lines)
         as x(account text, merchant_id uuid, affiliate_id uuid, debit numeric, credit numeric);

  return v_id;
end;
$$;

revoke all on function public.ledger_write(text, text, jsonb, uuid, uuid, text, uuid, uuid, date) from public, anon, authenticated;

-- 4) Expenses ---------------------------------------------------------------------------------------------------
create sequence if not exists public.expense_code_seq start 1001;

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('EX-' || nextval('public.expense_code_seq')),
  category text not null check (category in (
    'salaries', 'servers', 'messages', 'transfer_fees', 'marketing', 'rent', 'shipping', 'other', 'stock'
  )),
  description text not null check (char_length(description) between 3 and 300),
  amount_egp numeric(12, 2) not null check (amount_egp > 0),
  paid_from text not null check (paid_from in ('instapay', 'wallet')),
  spent_on date not null,
  reference text check (reference is null or char_length(reference) <= 80),
  entry_id uuid references public.ledger_entries (id) on delete restrict,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  created_by_name text,
  reversed_at timestamptz,
  reversed_by_name text,
  reverse_reason text,
  reversal_entry_id uuid references public.ledger_entries (id) on delete restrict
);

create index if not exists expenses_spent_on_idx on public.expenses (spent_on desc);

comment on table public.expenses is
  'What Bayya3een pays from its own accounts. category stock = buying stock (inventory, not an expense). Never edited: reversed with a reason.';

alter table public.expenses enable row level security;
revoke all on public.expenses from anon, authenticated;
grant select on public.expenses to authenticated;

drop policy if exists expenses_admin_read on public.expenses;
create policy expenses_admin_read on public.expenses
  for select to authenticated using (public.ledger_can_read());

create or replace function public.expense_account(p_category text)
returns text
language sql
immutable
as $$
  select case p_category
    when 'salaries' then 'opex_salaries' when 'servers' then 'opex_servers' when 'messages' then 'opex_messages'
    when 'transfer_fees' then 'opex_transfer_fees' when 'marketing' then 'opex_marketing' when 'rent' then 'opex_rent'
    when 'shipping' then 'opex_shipping' when 'other' then 'opex_other' when 'stock' then 'inventory'
  end;
$$;

create or replace function public.finance_can_edit()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_super_admin() or public.admin_section_access('finance') = 'edit';
$$;

revoke all on function public.finance_can_edit() from public, anon;
grant execute on function public.finance_can_edit() to authenticated;

create or replace function public.admin_record_expense(
  p_category text,
  p_amount numeric,
  p_paid_from text,
  p_spent_on date,
  p_description text,
  p_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_desc text := btrim(coalesce(p_description, ''));
  v_ref text := nullif(btrim(coalesce(p_reference, '')), '');
  v_exp public.expenses%rowtype;
  v_entry uuid;
  v_code text;
begin
  if not public.finance_can_edit() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if public.expense_account(p_category) is null then
    raise exception 'invalid_category' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 10000000 or round(p_amount, 2) <> p_amount then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if p_paid_from not in ('instapay', 'wallet') then
    raise exception 'invalid_account' using errcode = '22023';
  end if;
  if p_spent_on is null or p_spent_on > v_today or p_spent_on < v_today - 366 then
    raise exception 'invalid_date' using errcode = '22023';
  end if;
  if char_length(v_desc) < 3 or char_length(v_desc) > 300 then
    raise exception 'description_required' using errcode = '22023';
  end if;
  if char_length(coalesce(v_ref, '')) > 80 then
    raise exception 'reference_too_long' using errcode = '22023';
  end if;

  insert into public.expenses (category, description, amount_egp, paid_from, spent_on, reference, created_by, created_by_name)
  values (p_category, v_desc, p_amount, p_paid_from, p_spent_on, v_ref, auth.uid(), public.admin_name())
  returning * into v_exp;

  v_entry := public.ledger_write(
    case when p_category = 'stock' then 'stock_purchase' else 'expense' end,
    format('%s %s · %s', v_exp.code, v_desc, coalesce(v_ref, '')),
    jsonb_build_array(
      jsonb_build_object('account', public.expense_account(p_category), 'debit', p_amount),
      jsonb_build_object('account', public.ledger_cash_account(p_paid_from), 'credit', p_amount)
    ),
    null, null, 'expense', v_exp.id, null, p_spent_on
  );

  update public.expenses set entry_id = v_entry where id = v_exp.id;
  select e.code into v_code from public.ledger_entries e where e.id = v_entry;
  return jsonb_build_object('id', v_exp.id, 'code', v_exp.code, 'entry', v_code);
end;
$$;

revoke all on function public.admin_record_expense(text, numeric, text, date, text, text) from public, anon;
grant execute on function public.admin_record_expense(text, numeric, text, date, text, text) to authenticated;

-- 5) Undo an expense: a reversing entry, same day as the original (until month close says otherwise) ----------------
create or replace function public.admin_reverse_expense(p_expense uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_exp public.expenses%rowtype;
  v_orig public.ledger_entries%rowtype;
  v_lines jsonb;
  v_entry uuid;
  v_code text;
begin
  if not public.finance_can_edit() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 300 then
    raise exception 'reason_required' using errcode = '22023';
  end if;

  select * into v_exp from public.expenses where id = p_expense for update;
  if v_exp.id is null then
    raise exception 'expense_not_found' using errcode = '22023';
  end if;
  if v_exp.reversed_at is not null then
    raise exception 'already_reversed' using errcode = 'P0001';
  end if;
  select * into v_orig from public.ledger_entries where id = v_exp.entry_id;

  select jsonb_agg(jsonb_build_object('account', l.account, 'merchant_id', l.merchant_id, 'affiliate_id', l.affiliate_id,
                                      'debit', l.credit, 'credit', l.debit))
    into v_lines
    from public.ledger_lines l where l.entry_id = v_orig.id;

  v_entry := public.ledger_write(
    'reversal', format('قيد عكسي لـ %s (%s): %s', v_orig.code, v_exp.code, v_reason), v_lines,
    null, null, 'expense', v_exp.id, v_orig.id, v_orig.entry_date
  );

  update public.expenses
     set reversed_at = now(), reversed_by_name = public.admin_name(), reverse_reason = v_reason, reversal_entry_id = v_entry
   where id = v_exp.id;
  select e.code into v_code from public.ledger_entries e where e.id = v_entry;
  return jsonb_build_object('code', v_exp.code, 'entry', v_code);
end;
$$;

revoke all on function public.admin_reverse_expense(uuid, text) from public, anon;
grant execute on function public.admin_reverse_expense(uuid, text) to authenticated;
