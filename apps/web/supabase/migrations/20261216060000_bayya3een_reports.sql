-- Phase 4 · step 5: reports.
--
-- * Balances of every account (and merchant / seller) as they stood at the end of a day, for the monthly report.
-- * Every CSV export of finance data is written to the activity log: who exported what, for which month.

create or replace function public.ledger_balances_at(p_date date)
returns table (account text, name_ar text, kind text, sort_order integer, balance_egp numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.ledger_can_read() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select a.code, a.name_ar, a.kind, a.sort_order,
         coalesce(sum(case when a.kind in ('asset', 'expense') then l.debit - l.credit else l.credit - l.debit end), 0)
    from public.ledger_accounts a
    left join public.ledger_lines l on l.account = a.code
     and exists (select 1 from public.ledger_entries e where e.id = l.entry_id and e.entry_date <= p_date)
   group by a.code, a.name_ar, a.kind, a.sort_order
   order by a.sort_order;
end;
$$;

revoke all on function public.ledger_balances_at(date) from public, anon;
grant execute on function public.ledger_balances_at(date) to authenticated;

create or replace function public.admin_log_finance_export(p_what text, p_period text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor record;
begin
  if not public.ledger_can_read() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_what not in ('ledger', 'orders', 'settlements', 'withdrawals', 'expenses', 'pnl') then
    raise exception 'invalid_export' using errcode = '22023';
  end if;
  select * into v_actor from public.audit_actor();
  insert into public.audit_log (actor_id, actor_name, actor_kind, table_name, row_id, action, before, after)
  values (v_actor.actor_id, v_actor.actor_name, v_actor.actor_kind, 'finance_exports', p_what, 'insert', null,
          jsonb_build_object('export', p_what, 'period', left(coalesce(p_period, ''), 20)));
end;
$$;

revoke all on function public.admin_log_finance_export(text, text) from public, anon;
grant execute on function public.admin_log_finance_export(text, text) to authenticated;
