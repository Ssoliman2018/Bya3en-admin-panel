-- Phase 4 · step 6: closing a month.
--
-- A month is closed once its checklist is clear: it has ended, earlier months are closed, every cash movement is
-- covered by a bank statement and matched or explained, and no customer payment or seller withdrawal is waiting.
-- A closed month is locked:
--   * no ledger entry may be dated inside it (manual expenses are refused; undoing something from it posts the
--     correcting entry today, in the open month);
--   * its reconciliation is frozen (statement lines dated inside it are skipped on upload, and nothing in it can be
--     matched, unmatched, explained or deleted).
-- What the month looked like when it was closed (P&L, balances, checklist) is kept with the close.
-- Only a super admin can reopen the latest closed month, with a reason; the close and the reopen are both logged.

-- 1) Closes ---------------------------------------------------------------------------------------------------------
create table if not exists public.finance_month_closes (
  id uuid primary key default gen_random_uuid(),
  month date not null check (extract(day from month) = 1),
  closed_at timestamptz not null default now(),
  closed_by uuid references auth.users (id) on delete set null,
  closed_by_name text,
  note text check (char_length(note) <= 500),
  checklist jsonb not null,
  snapshot jsonb not null,
  reopened_at timestamptz,
  reopened_by_name text,
  reopen_reason text check (char_length(reopen_reason) <= 500)
);

create unique index if not exists finance_month_closes_one_open
  on public.finance_month_closes (month) where reopened_at is null;

alter table public.finance_month_closes enable row level security;
drop policy if exists finance_month_closes_read on public.finance_month_closes;
create policy finance_month_closes_read on public.finance_month_closes
  for select to authenticated using (public.ledger_can_read());
revoke insert, update, delete on public.finance_month_closes from anon, authenticated;
grant select on public.finance_month_closes to authenticated;

drop trigger if exists audit_row on public.finance_month_closes;
create trigger audit_row after insert or update or delete on public.finance_month_closes
  for each row execute function public.audit_row();

create or replace function public.month_is_closed(p_date date)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_date is not null and exists (
    select 1 from public.finance_month_closes c
     where c.month = date_trunc('month', p_date)::date and c.reopened_at is null
  );
$$;

revoke all on function public.month_is_closed(date) from public, anon;
grant execute on function public.month_is_closed(date) to authenticated;

-- 2) The lock on the ledger ----------------------------------------------------------------------------------------
create or replace function public.ledger_entries_closed_month()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.month_is_closed(new.entry_date) then
    raise exception 'month_closed' using errcode = 'P0001', detail = to_char(new.entry_date, 'YYYY-MM');
  end if;
  return new;
end;
$$;

revoke all on function public.ledger_entries_closed_month() from public, anon, authenticated;

drop trigger if exists ledger_entries_closed_month on public.ledger_entries;
create trigger ledger_entries_closed_month
  before insert on public.ledger_entries
  for each row execute function public.ledger_entries_closed_month();

-- The single writer: a reversal of something in a closed month moves to today.
create or replace function public.ledger_write(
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
  v_date date := coalesce(p_entry_date, (now() at time zone 'Africa/Cairo')::date);
  v_memo text := p_memo;
begin
  -- Undoing something from a closed month: the correction is posted today, the closed month stays as it was.
  if p_reverses_id is not null and public.month_is_closed(v_date) then
    v_date := (now() at time zone 'Africa/Cairo')::date;
    v_memo := v_memo || ' · شهر الأصل مقفول';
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
      detail = format('%s: debit %s, credit %s', p_kind, v_debit, v_credit);
  end if;

  insert into public.ledger_entries (
    kind, order_id, return_id, source_type, source_id, reverses_id, memo, posted_by, posted_by_name, entry_date
  ) values (
    p_kind, p_order_id, p_return_id, p_source_type, p_source_id, p_reverses_id, v_memo, auth.uid(),
    coalesce(public.admin_name(), 'النظام'), v_date
  )
  returning id into v_id;

  insert into public.ledger_lines (entry_id, account, merchant_id, affiliate_id, debit, credit)
  select v_id, x.account, x.merchant_id, x.affiliate_id, x.debit, x.credit
    from jsonb_to_recordset(v_lines)
         as x(account text, merchant_id uuid, affiliate_id uuid, debit numeric, credit numeric);

  return v_id;
end;
$$;

-- 3) Reconciliation across a closed month ---------------------------------------------------------------------------
-- An entry and its reversal cancel out only inside one month. Undone after its month was closed, the original stays
-- a movement of the closed month (as it was reconciled) and the reversal is a movement of the month it was posted in.
create or replace view public.ledger_cash_movements
with (security_invoker = true) as
select e.id as entry_id,
       e.code,
       e.kind,
       e.entry_date,
       e.memo,
       case l.account when 'cash_instapay' then 'instapay' else 'wallet' end as account,
       sum(l.debit - l.credit) as amount_egp,
       coalesce(
         case e.kind
           when 'payment_received' then (select o.payment_reference from public.orders o where o.id = e.order_id)
           when 'order_refunded' then (select o.refund_reference from public.orders o where o.id = e.order_id)
           when 'return_refunded' then (select r.refund_reference from public.order_returns r where r.id = e.return_id)
           when 'merchant_payout' then (select s.payout_reference from public.merchant_settlements s where s.payout_entry_id = e.id)
           when 'affiliate_payout' then (select w.reference from public.affiliate_withdrawals w where w.ledger_entry_id = e.id)
           when 'expense' then (select x.reference from public.expenses x where x.entry_id = e.id)
           when 'stock_purchase' then (select x.reference from public.expenses x where x.entry_id = e.id)
           when 'subscription_paid' then (select p.invoice_code from public.subscription_payments p where p.id = e.source_id)
           when 'subscription_refunded' then (select p.invoice_code from public.subscription_payments p where p.id = e.source_id)
         end, '') as reference
  from public.ledger_entries e
  join public.ledger_lines l on l.entry_id = e.id
 where l.account in ('cash_instapay', 'cash_wallet')
   and not (e.kind = 'reversal' and exists (
         select 1 from public.ledger_entries o
          where o.id = e.reverses_id and date_trunc('month', o.entry_date) = date_trunc('month', e.entry_date)))
   and not exists (
         select 1 from public.ledger_entries r
          where r.reverses_id = e.id and date_trunc('month', r.entry_date) = date_trunc('month', e.entry_date))
 group by e.id, l.account
having sum(l.debit - l.credit) <> 0;

create or replace view public.recon_missing_movements
with (security_invoker = true) as
select m.*
  from public.ledger_cash_movements m
 where exists (
         select 1 from public.bank_statements s
          where s.account = m.account and m.entry_date between s.date_from and s.date_to
       )
   and not exists (select 1 from public.bank_statement_lines b where b.matched_entry_id = m.entry_id)
   and not exists (select 1 from public.recon_entry_notes n where n.entry_id = m.entry_id and n.account = m.account)
   and not public.month_is_closed(m.entry_date);

-- A reversal reopens the original's statement line only when both are in the same month.
create or replace function public.recon_on_reversal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.reverses_id is not null and exists (
    select 1 from public.ledger_entries o
     where o.id = new.reverses_id and date_trunc('month', o.entry_date) = date_trunc('month', new.entry_date)
  ) then
    update public.bank_statement_lines
       set matched_entry_id = null, match_kind = null, matched_at = null, matched_by_name = null
     where matched_entry_id = new.reverses_id;
    delete from public.recon_entry_notes where entry_id = new.reverses_id;
  end if;
  return null;
end;
$$;

revoke all on function public.recon_on_reversal() from public, anon, authenticated;

create or replace function public.recon_auto_match(p_account text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.bank_statement_lines%rowtype;
  v_entry uuid;
  v_kind text;
  v_count integer := 0;
  v_ref text;
  v_text text;
begin
  for v_line in
    select * from public.bank_statement_lines
     where account = p_account and matched_entry_id is null and explanation is null
       and not public.month_is_closed(tx_date)
     order by tx_date, line_no
  loop
    v_entry := null;
    v_ref := public.recon_norm(v_line.reference);
    v_text := v_ref || public.recon_norm(v_line.description);

    -- Same amount and the same transfer reference (or ours written inside the bank's text).
    select m.entry_id into v_entry
      from public.ledger_cash_movements m
     where m.account = p_account and m.amount_egp = v_line.amount_egp
       and public.recon_norm(m.reference) <> ''
       and (public.recon_norm(m.reference) = v_ref
            or (char_length(public.recon_norm(m.reference)) >= 6 and position(public.recon_norm(m.reference) in v_text) > 0))
       and not exists (select 1 from public.bank_statement_lines b where b.matched_entry_id = m.entry_id)
       and not public.month_is_closed(m.entry_date)
     order by abs(m.entry_date - v_line.tx_date), m.code
     limit 1;
    v_kind := 'reference';

    -- Same amount within 3 days, when exactly one entry and one open line fit.
    if v_entry is null then
      v_kind := 'amount_date';
      select min(m.entry_id::text)::uuid into v_entry
        from public.ledger_cash_movements m
       where m.account = p_account and m.amount_egp = v_line.amount_egp
         and abs(m.entry_date - v_line.tx_date) <= 3
         and not exists (select 1 from public.bank_statement_lines b where b.matched_entry_id = m.entry_id)
         and not public.month_is_closed(m.entry_date)
      having count(*) = 1;
      if v_entry is not null and (
        select count(*) from public.bank_statement_lines b
         where b.account = p_account and b.matched_entry_id is null and b.explanation is null
           and b.amount_egp = v_line.amount_egp
           and abs(b.tx_date - (select entry_date from public.ledger_entries where id = v_entry)) <= 3
      ) > 1 then
        v_entry := null;
      end if;
    end if;

    if v_entry is not null then
      update public.bank_statement_lines
         set matched_entry_id = v_entry, match_kind = v_kind, matched_at = now(), matched_by_name = 'مطابقة تلقائية'
       where id = v_line.id;
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.recon_auto_match(text) from public, anon, authenticated;

-- Statement lines of a closed month: new ones are skipped on upload, existing ones are frozen.
create or replace function public.recon_lines_closed_month()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if public.month_is_closed(new.tx_date) then
      return null;
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if public.month_is_closed(old.tx_date) then
      raise exception 'month_closed' using errcode = 'P0001', detail = to_char(old.tx_date, 'YYYY-MM');
    end if;
    return old;
  end if;
  if (new.matched_entry_id is distinct from old.matched_entry_id or new.explanation is distinct from old.explanation)
     and (public.month_is_closed(old.tx_date)
          or public.month_is_closed((select e.entry_date from public.ledger_entries e where e.id = old.matched_entry_id))
          or public.month_is_closed((select e.entry_date from public.ledger_entries e where e.id = new.matched_entry_id))) then
    raise exception 'month_closed' using errcode = 'P0001', detail = to_char(old.tx_date, 'YYYY-MM');
  end if;
  return new;
end;
$$;

revoke all on function public.recon_lines_closed_month() from public, anon, authenticated;

drop trigger if exists recon_lines_closed_month on public.bank_statement_lines;
create trigger recon_lines_closed_month
  before insert or update or delete on public.bank_statement_lines
  for each row execute function public.recon_lines_closed_month();

create or replace function public.recon_notes_closed_month()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry uuid := case when tg_op = 'DELETE' then old.entry_id else new.entry_id end;
begin
  if public.month_is_closed((select e.entry_date from public.ledger_entries e where e.id = v_entry)) then
    raise exception 'month_closed' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.recon_notes_closed_month() from public, anon, authenticated;

drop trigger if exists recon_notes_closed_month on public.recon_entry_notes;
create trigger recon_notes_closed_month
  before insert or update or delete on public.recon_entry_notes
  for each row execute function public.recon_notes_closed_month();

-- 4) The checklist -------------------------------------------------------------------------------------------------
-- [{key, ok, count, amount, blocking}] for one month (its first day).
create or replace function public.finance_close_checklist(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_end timestamptz := ((date_trunc('month', p_month) + interval '1 month')::timestamp at time zone 'Africa/Cairo');
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_earlier integer;
  v_uncovered integer;
  v_recon integer;
  v_payments integer;
  v_withdrawals integer;
  v_refunds integer;
  v_refunds_amount numeric;
  v_settlements integer;
  v_settlements_amount numeric;
begin
  if not public.ledger_can_read() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select count(*) into v_earlier
    from (select distinct date_trunc('month', e.entry_date)::date as m
            from public.ledger_entries e where e.entry_date < v_from) x
   where not public.month_is_closed(x.m);

  select count(*) into v_uncovered
    from public.ledger_cash_movements m
   where m.entry_date between v_from and v_to
     and not exists (select 1 from public.bank_statements s
                      where s.account = m.account and m.entry_date between s.date_from and s.date_to);

  v_recon := public.recon_open_count(v_from, v_to);

  select count(*) into v_payments
    from public.orders o where o.payment_status = 'submitted' and o.created_at < v_end;

  select count(*) into v_withdrawals
    from public.affiliate_withdrawals w where w.status = 'pending' and w.requested_at < v_end;

  -- Owed back to customers: cancelled paid orders and returns that arrived, not refunded yet.
  select count(*), coalesce(sum(x.amount), 0) into v_refunds, v_refunds_amount
    from (select o.total_egp as amount from public.orders o where o.payment_status = 'refund_due'
          union all
          select r.refund_egp from public.order_returns r where r.status = 'received') x;

  select count(*), coalesce(sum(s.net_egp), 0) into v_settlements, v_settlements_amount
    from public.merchant_settlements s where s.status = 'due' and not s.legacy;

  return jsonb_build_array(
    jsonb_build_object('key', 'ended', 'ok', v_to < v_today, 'blocking', true),
    jsonb_build_object('key', 'earlier_closed', 'ok', v_earlier = 0, 'count', v_earlier, 'blocking', true),
    jsonb_build_object('key', 'statements', 'ok', v_uncovered = 0, 'count', v_uncovered, 'blocking', true),
    jsonb_build_object('key', 'recon', 'ok', v_recon = 0, 'count', v_recon, 'blocking', true),
    jsonb_build_object('key', 'payments', 'ok', v_payments = 0, 'count', v_payments, 'blocking', true),
    jsonb_build_object('key', 'withdrawals', 'ok', v_withdrawals = 0, 'count', v_withdrawals, 'blocking', true),
    jsonb_build_object('key', 'refunds_due', 'ok', v_refunds = 0, 'count', v_refunds, 'amount', v_refunds_amount, 'blocking', false),
    jsonb_build_object('key', 'settlements_due', 'ok', v_settlements = 0, 'count', v_settlements,
                       'amount', v_settlements_amount, 'blocking', false)
  );
end;
$$;

revoke all on function public.finance_close_checklist(date) from public, anon;
grant execute on function public.finance_close_checklist(date) to authenticated;

-- 5) Close and reopen ----------------------------------------------------------------------------------------------
create or replace function public.admin_close_month(p_month date, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_checklist jsonb;
  v_snapshot jsonb;
  v_id uuid;
begin
  if not public.finance_can_edit() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_month is null then
    raise exception 'invalid_month' using errcode = '22023';
  end if;
  if char_length(coalesce(v_note, '')) > 500 then
    raise exception 'note_too_long' using errcode = '22023';
  end if;
  -- One close at a time, and nothing posted into the month while it is being closed.
  perform pg_advisory_xact_lock(hashtext('finance_month_close'));
  lock table public.ledger_entries in share row exclusive mode;

  if public.month_is_closed(v_from) then
    raise exception 'already_closed' using errcode = 'P0001';
  end if;

  v_checklist := public.finance_close_checklist(v_from);
  if exists (select 1 from jsonb_array_elements(v_checklist) c
              where (c ->> 'blocking')::boolean and not (c ->> 'ok')::boolean) then
    raise exception 'checklist_open' using errcode = 'P0001';
  end if;

  v_snapshot := jsonb_build_object(
    'pnl', (select coalesce(jsonb_agg(jsonb_build_object('line', p.line, 'channel', p.channel, 'amount', p.amount)), '[]'::jsonb)
              from public.finance_pnl(v_from, v_to) p),
    'balances', (select coalesce(jsonb_agg(jsonb_build_object('account', b.account, 'balance', b.balance_egp)), '[]'::jsonb)
                   from public.ledger_balances_at(v_to) b),
    'entries', (select count(*) from public.ledger_entries e where e.entry_date between v_from and v_to),
    'last_entry', (select max(e.code) from public.ledger_entries e where e.entry_date between v_from and v_to)
  );

  insert into public.finance_month_closes (month, closed_by, closed_by_name, note, checklist, snapshot)
  values (v_from, auth.uid(), public.admin_name(), v_note, v_checklist, v_snapshot)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'month', v_from);
end;
$$;

revoke all on function public.admin_close_month(date, text) from public, anon;
grant execute on function public.admin_close_month(date, text) to authenticated;

create or replace function public.admin_reopen_month(p_month date, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_close public.finance_month_closes%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(v_reason) < 10 or char_length(v_reason) > 500 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('finance_month_close'));

  select * into v_close from public.finance_month_closes
   where month = v_from and reopened_at is null for update;
  if v_close.id is null then
    raise exception 'not_closed' using errcode = 'P0001';
  end if;
  -- Months reopen from the latest back.
  if exists (select 1 from public.finance_month_closes where month > v_from and reopened_at is null) then
    raise exception 'later_month_closed' using errcode = 'P0001';
  end if;

  update public.finance_month_closes
     set reopened_at = now(), reopened_by_name = public.admin_name(), reopen_reason = v_reason
   where id = v_close.id;
  return jsonb_build_object('month', v_from);
end;
$$;

revoke all on function public.admin_reopen_month(date, text) from public, anon;
grant execute on function public.admin_reopen_month(date, text) to authenticated;
