-- Phase 4 · step 3: reconciling the InstaPay and wallet statements with the ledger.
--
-- Finance uploads the account statement (CSV). Each line is matched to the ledger entry that moved the same
-- money: by transfer reference first, then by amount within 3 days when only one entry fits. What is left is a
-- difference: a statement line with no entry, or an entry of ours that is not on the statement. Every
-- difference is explained with a note, or fixed with an entry (an expense from the line, a payment confirmed
-- on the order). Reconciliation never writes to or edits the ledger itself.
-- The old demo table finance_recon is no longer used.

-- 1) Money that went through our accounts, per ledger entry ------------------------------------------------------
-- One row per entry and account: + came in, − went out. Reversed entries and their reversals cancel out and are
-- left out.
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
   and e.kind <> 'reversal'
   and not exists (select 1 from public.ledger_entries r where r.reverses_id = e.id)
 group by e.id, l.account
having sum(l.debit - l.credit) <> 0;

grant select on public.ledger_cash_movements to authenticated;

-- 2) Tables ---------------------------------------------------------------------------------------------------------
create sequence if not exists public.bank_statement_seq start 101;

create table if not exists public.bank_statements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('ST-' || nextval('public.bank_statement_seq')),
  account text not null check (account in ('instapay', 'wallet')),
  file_name text not null check (char_length(file_name) between 1 and 200),
  date_from date,
  date_to date,
  lines_added integer not null default 0,
  lines_skipped integer not null default 0,
  uploaded_at timestamptz not null default now(),
  uploaded_by uuid references auth.users (id) on delete set null,
  uploaded_by_name text
);

create table if not exists public.bank_statement_lines (
  id uuid primary key default gen_random_uuid(),
  statement_id uuid not null references public.bank_statements (id) on delete cascade,
  account text not null check (account in ('instapay', 'wallet')),
  line_no integer not null,
  tx_date date not null,
  amount_egp numeric(12, 2) not null check (amount_egp <> 0),
  reference text,
  description text,
  raw jsonb not null default '{}'::jsonb,
  fingerprint text not null,
  matched_entry_id uuid references public.ledger_entries (id) on delete restrict,
  match_kind text check (match_kind in ('reference', 'amount_date', 'manual')),
  matched_at timestamptz,
  matched_by_name text,
  explanation text check (explanation is null or char_length(explanation) between 5 and 300),
  explained_at timestamptz,
  explained_by_name text,
  constraint bank_statement_lines_match_check check ((matched_entry_id is null) = (match_kind is null))
);

-- The same line in two overlapping statements is kept once.
create unique index if not exists bank_statement_lines_once on public.bank_statement_lines (account, fingerprint);
-- An entry is matched to one line at most.
create unique index if not exists bank_statement_lines_entry_once
  on public.bank_statement_lines (matched_entry_id) where matched_entry_id is not null;
create index if not exists bank_statement_lines_open_idx
  on public.bank_statement_lines (account, tx_date) where matched_entry_id is null and explanation is null;

-- Our entries that are not on the statement, explained.
create table if not exists public.recon_entry_notes (
  entry_id uuid not null references public.ledger_entries (id) on delete restrict,
  account text not null check (account in ('instapay', 'wallet')),
  note text not null check (char_length(note) between 5 and 300),
  noted_at timestamptz not null default now(),
  noted_by_name text,
  primary key (entry_id, account)
);

-- How each account's CSV is read: column names and the date order. Saved on the first upload.
create table if not exists public.statement_formats (
  account text primary key check (account in ('instapay', 'wallet')),
  mapping jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by_name text
);

alter table public.bank_statements enable row level security;
alter table public.bank_statement_lines enable row level security;
alter table public.recon_entry_notes enable row level security;
alter table public.statement_formats enable row level security;
revoke all on public.bank_statements, public.bank_statement_lines, public.recon_entry_notes, public.statement_formats
  from anon, authenticated;
grant select on public.bank_statements, public.bank_statement_lines, public.recon_entry_notes, public.statement_formats
  to authenticated;

drop policy if exists bank_statements_read on public.bank_statements;
create policy bank_statements_read on public.bank_statements for select to authenticated using (public.ledger_can_read());
drop policy if exists bank_statement_lines_read on public.bank_statement_lines;
create policy bank_statement_lines_read on public.bank_statement_lines for select to authenticated using (public.ledger_can_read());
drop policy if exists recon_entry_notes_read on public.recon_entry_notes;
create policy recon_entry_notes_read on public.recon_entry_notes for select to authenticated using (public.ledger_can_read());
drop policy if exists statement_formats_read on public.statement_formats;
create policy statement_formats_read on public.statement_formats for select to authenticated using (public.ledger_can_read());

-- Who matched, explained or removed what (imports are recorded on the statement itself).
drop trigger if exists audit_row on public.bank_statements;
create trigger audit_row after insert or delete on public.bank_statements
  for each row execute function public.audit_row();
drop trigger if exists audit_row on public.bank_statement_lines;
create trigger audit_row after update on public.bank_statement_lines
  for each row execute function public.audit_row();
drop trigger if exists audit_row on public.recon_entry_notes;
create trigger audit_row after insert or update or delete on public.recon_entry_notes
  for each row execute function public.audit_row();

-- 3) Matching ---------------------------------------------------------------------------------------------------------
create or replace function public.recon_norm(p text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- Matches what is still open for one account. Returns how many lines it matched.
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

-- 4) Upload ------------------------------------------------------------------------------------------------------------
-- p_lines: [{date: 'yyyy-mm-dd', amount: +in/−out, reference, description, raw: {column: value}}], as the page read
-- them with the saved column mapping.
create or replace function public.admin_import_statement(
  p_account text,
  p_file_name text,
  p_mapping jsonb,
  p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_st public.bank_statements%rowtype;
  v_added integer;
  v_total integer;
  v_matched integer;
begin
  if not public.finance_can_edit() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_account not in ('instapay', 'wallet') then
    raise exception 'invalid_account' using errcode = '22023';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'empty_statement' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) > 3000 then
    raise exception 'too_many_lines' using errcode = '22023';
  end if;

  drop table if exists t_lines;
  create temp table t_lines on commit drop as
  select x.ord::integer as line_no,
         (x.v ->> 'date')::date as tx_date,
         round((x.v ->> 'amount')::numeric, 2) as amount_egp,
         nullif(btrim(left(x.v ->> 'reference', 120)), '') as reference,
         nullif(btrim(left(x.v ->> 'description', 300)), '') as description,
         coalesce(x.v -> 'raw', '{}'::jsonb) as raw
    from jsonb_array_elements(p_lines) with ordinality as x(v, ord);

  if exists (select 1 from t_lines where tx_date is null or tx_date > v_today + 1 or tx_date < v_today - 730) then
    raise exception 'invalid_date' using errcode = '22023',
      detail = (select min(line_no)::text from t_lines where tx_date is null or tx_date > v_today + 1 or tx_date < v_today - 730);
  end if;
  if exists (select 1 from t_lines where amount_egp is null or amount_egp = 0 or abs(amount_egp) > 100000000) then
    raise exception 'invalid_amount' using errcode = '22023',
      detail = (select min(line_no)::text from t_lines where amount_egp is null or amount_egp = 0 or abs(amount_egp) > 100000000);
  end if;

  insert into public.bank_statements (account, file_name, date_from, date_to, uploaded_by, uploaded_by_name)
  select p_account, left(coalesce(nullif(btrim(p_file_name), ''), 'statement.csv'), 200), min(tx_date), max(tx_date),
         auth.uid(), public.admin_name()
    from t_lines
  returning * into v_st;

  -- The n-th identical line of a day keeps its own place, so a later statement that repeats days is skipped.
  insert into public.bank_statement_lines (statement_id, account, line_no, tx_date, amount_egp, reference, description, raw, fingerprint)
  select v_st.id, p_account, t.line_no, t.tx_date, t.amount_egp, t.reference, t.description, t.raw,
         md5(concat_ws('|', t.tx_date, t.amount_egp, public.recon_norm(t.reference), coalesce(t.description, ''),
             row_number() over (partition by t.tx_date, t.amount_egp, public.recon_norm(t.reference), coalesce(t.description, '') order by t.line_no)))
    from t_lines t
  on conflict (account, fingerprint) do nothing;
  get diagnostics v_added = row_count;
  select count(*) into v_total from t_lines;

  update public.bank_statements set lines_added = v_added, lines_skipped = v_total - v_added where id = v_st.id;

  if p_mapping is not null and jsonb_typeof(p_mapping) = 'object' then
    insert into public.statement_formats (account, mapping, updated_at, updated_by_name)
    values (p_account, p_mapping, now(), public.admin_name())
    on conflict (account) do update set mapping = excluded.mapping, updated_at = now(), updated_by_name = excluded.updated_by_name;
  end if;

  v_matched := public.recon_auto_match(p_account);
  return jsonb_build_object('code', v_st.code, 'added', v_added, 'skipped', v_total - v_added, 'matched', v_matched);
end;
$$;

revoke all on function public.admin_import_statement(text, text, jsonb, jsonb) from public, anon;
grant execute on function public.admin_import_statement(text, text, jsonb, jsonb) to authenticated;

-- Wrong file: remove the statement and its lines. The ledger is not touched.
create or replace function public.admin_delete_statement(p_statement uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.finance_can_edit() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.bank_statements where id = p_statement;
  if not found then
    raise exception 'statement_not_found' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.admin_delete_statement(uuid) from public, anon;
grant execute on function public.admin_delete_statement(uuid) to authenticated;

create or replace function public.admin_recon_rematch(p_account text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.finance_can_edit() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return public.recon_auto_match(p_account);
end;
$$;

revoke all on function public.admin_recon_rematch(text) from public, anon;
grant execute on function public.admin_recon_rematch(text) to authenticated;

-- 5) Working the differences --------------------------------------------------------------------------------------------
create or replace function public.admin_recon_match(p_line uuid, p_entry uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.bank_statement_lines%rowtype;
  v_amount numeric;
begin
  if not public.finance_can_edit() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_line from public.bank_statement_lines where id = p_line for update;
  if v_line.id is null then
    raise exception 'line_not_found' using errcode = '22023';
  end if;
  if v_line.matched_entry_id is not null then
    raise exception 'already_matched' using errcode = 'P0001';
  end if;
  select m.amount_egp into v_amount from public.ledger_cash_movements m
   where m.entry_id = p_entry and m.account = v_line.account;
  if v_amount is null then
    raise exception 'entry_not_on_account' using errcode = '22023';
  end if;
  if v_amount <> v_line.amount_egp then
    raise exception 'amount_mismatch' using errcode = '22023';
  end if;
  if exists (select 1 from public.bank_statement_lines b where b.matched_entry_id = p_entry) then
    raise exception 'entry_already_matched' using errcode = 'P0001';
  end if;

  update public.bank_statement_lines
     set matched_entry_id = p_entry, match_kind = 'manual', matched_at = now(), matched_by_name = public.admin_name(),
         explanation = null, explained_at = null, explained_by_name = null
   where id = p_line;
  delete from public.recon_entry_notes where entry_id = p_entry;
end;
$$;

revoke all on function public.admin_recon_match(uuid, uuid) from public, anon;
grant execute on function public.admin_recon_match(uuid, uuid) to authenticated;

create or replace function public.admin_recon_unmatch(p_line uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.finance_can_edit() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.bank_statement_lines
     set matched_entry_id = null, match_kind = null, matched_at = null, matched_by_name = null
   where id = p_line and matched_entry_id is not null;
  if not found then
    raise exception 'not_matched' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.admin_recon_unmatch(uuid) from public, anon;
grant execute on function public.admin_recon_unmatch(uuid) to authenticated;

-- A note on a statement line (null clears it).
create or replace function public.admin_recon_explain_line(p_line uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.finance_can_edit() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_note is not null and char_length(v_note) not between 5 and 300 then
    raise exception 'note_required' using errcode = '22023';
  end if;
  update public.bank_statement_lines
     set explanation = v_note,
         explained_at = case when v_note is null then null else now() end,
         explained_by_name = case when v_note is null then null else public.admin_name() end
   where id = p_line and matched_entry_id is null;
  if not found then
    raise exception 'line_not_open' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.admin_recon_explain_line(uuid, text) from public, anon;
grant execute on function public.admin_recon_explain_line(uuid, text) to authenticated;

-- A note on one of our entries that is not on the statement (null clears it).
create or replace function public.admin_recon_explain_entry(p_entry uuid, p_account text, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.finance_can_edit() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_note is null then
    delete from public.recon_entry_notes where entry_id = p_entry and account = p_account;
    return;
  end if;
  if char_length(v_note) not between 5 and 300 then
    raise exception 'note_required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.ledger_cash_movements m where m.entry_id = p_entry and m.account = p_account) then
    raise exception 'entry_not_on_account' using errcode = '22023';
  end if;
  insert into public.recon_entry_notes (entry_id, account, note, noted_by_name)
  values (p_entry, p_account, v_note, public.admin_name())
  on conflict (entry_id, account) do update set note = excluded.note, noted_at = now(), noted_by_name = excluded.noted_by_name;
end;
$$;

revoke all on function public.admin_recon_explain_entry(uuid, text, text) from public, anon;
grant execute on function public.admin_recon_explain_entry(uuid, text, text) to authenticated;

-- Money that left the account and is ours to record (a bank fee, a bill): record it as an expense and match it.
create or replace function public.admin_recon_line_to_expense(p_line uuid, p_category text, p_description text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.bank_statement_lines%rowtype;
  v_res jsonb;
  v_entry uuid;
begin
  if not public.finance_can_edit() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_line from public.bank_statement_lines where id = p_line for update;
  if v_line.id is null or v_line.matched_entry_id is not null then
    raise exception 'line_not_open' using errcode = 'P0001';
  end if;
  if v_line.amount_egp >= 0 then
    raise exception 'not_money_out' using errcode = '22023';
  end if;

  v_res := public.admin_record_expense(p_category, -v_line.amount_egp, v_line.account,
                                       least(v_line.tx_date, (now() at time zone 'Africa/Cairo')::date),
                                       p_description, left(v_line.reference, 80));
  select entry_id into v_entry from public.expenses where id = (v_res ->> 'id')::uuid;
  update public.bank_statement_lines
     set matched_entry_id = v_entry, match_kind = 'manual', matched_at = now(), matched_by_name = public.admin_name(),
         explanation = null, explained_at = null, explained_by_name = null
   where id = p_line;
  return v_res;
end;
$$;

revoke all on function public.admin_recon_line_to_expense(uuid, text, text) from public, anon;
grant execute on function public.admin_recon_line_to_expense(uuid, text, text) to authenticated;

-- A reversed expense is no longer money that moved: its statement line goes back to the open differences.
create or replace function public.recon_on_reversal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.reverses_id is not null then
    update public.bank_statement_lines
       set matched_entry_id = null, match_kind = null, matched_at = null, matched_by_name = null
     where matched_entry_id = new.reverses_id;
    delete from public.recon_entry_notes where entry_id = new.reverses_id;
  end if;
  return null;
end;
$$;

revoke all on function public.recon_on_reversal() from public, anon, authenticated;

drop trigger if exists ledger_entries_recon_reversal on public.ledger_entries;
create trigger ledger_entries_recon_reversal
  after insert on public.ledger_entries
  for each row execute function public.recon_on_reversal();

-- 6) What is still open ----------------------------------------------------------------------------------------------
-- Our entries inside the dates a statement covers that no line matched and nobody explained.
create or replace view public.recon_missing_movements
with (security_invoker = true) as
select m.*
  from public.ledger_cash_movements m
 where exists (
         select 1 from public.bank_statements s
          where s.account = m.account and m.entry_date between s.date_from and s.date_to
       )
   and not exists (select 1 from public.bank_statement_lines b where b.matched_entry_id = m.entry_id)
   and not exists (select 1 from public.recon_entry_notes n where n.entry_id = m.entry_id and n.account = m.account);

grant select on public.recon_missing_movements to authenticated;

-- Per account and day: statement in/out, matched, open differences on both sides.
create or replace function public.recon_days(p_account text, p_from date default null, p_to date default null)
returns table (
  day date,
  statement_in numeric,
  statement_out numeric,
  lines integer,
  matched integer,
  explained integer,
  open_lines integer,
  open_entries integer
)
language sql
stable
security invoker
set search_path = public
as $$
  with l as (
    select tx_date as day,
           sum(greatest(amount_egp, 0)) as s_in,
           sum(least(amount_egp, 0)) as s_out,
           count(*) as n,
           count(*) filter (where matched_entry_id is not null) as m,
           count(*) filter (where matched_entry_id is null and explanation is not null) as x,
           count(*) filter (where matched_entry_id is null and explanation is null) as o
      from public.bank_statement_lines
     where account = p_account
       and (p_from is null or tx_date >= p_from) and (p_to is null or tx_date <= p_to)
     group by tx_date
  ), e as (
    select entry_date as day, count(*) as o
      from public.recon_missing_movements
     where account = p_account
       and (p_from is null or entry_date >= p_from) and (p_to is null or entry_date <= p_to)
     group by entry_date
  )
  select coalesce(l.day, e.day), coalesce(l.s_in, 0), coalesce(l.s_out, 0), coalesce(l.n, 0)::integer,
         coalesce(l.m, 0)::integer, coalesce(l.x, 0)::integer, coalesce(l.o, 0)::integer, coalesce(e.o, 0)::integer
    from l full join e on e.day = l.day
   order by 1 desc;
$$;

grant execute on function public.recon_days(text, date, date) to authenticated;

-- Open differences in a period, both accounts (used by the header and, later, the month close).
create or replace function public.recon_open_count(p_from date default null, p_to date default null)
returns integer
language sql
stable
security invoker
set search_path = public
as $$
  select (
    (select count(*) from public.bank_statement_lines
      where matched_entry_id is null and explanation is null
        and (p_from is null or tx_date >= p_from) and (p_to is null or tx_date <= p_to))
    + (select count(*) from public.recon_missing_movements
        where (p_from is null or entry_date >= p_from) and (p_to is null or entry_date <= p_to))
  )::integer;
$$;

grant execute on function public.recon_open_count(date, date) to authenticated;
