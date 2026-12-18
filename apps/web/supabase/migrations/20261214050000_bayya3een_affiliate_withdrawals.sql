-- Phase 3 · step 5: affiliate withdrawals.
--
-- * The affiliate asks for an amount from their available balance (at least commission_settings.min_withdraw_egp),
--   to their payout account (wallet or InstaPay). One request at a time; it is held out of the balance at once.
-- * The Super Admin sends it and writes the transfer reference: ledger Dr affiliate_payable / Cr cash.
-- * The Super Admin or finance (edit) can reject it with a reason; the affiliate can cancel it while it waits.
--   Either way the amount is back in the balance.
-- * Old demo requests (not from the app) can still be closed, but never touch the ledger.

-- 1) Columns ---------------------------------------------------------------------------------------------------
create sequence if not exists public.affiliate_withdrawal_seq start 30502;

alter table public.affiliate_withdrawals
  add column if not exists from_app boolean not null default false,
  add column if not exists payout_account text,
  add column if not exists reference text,
  add column if not exists balance_before_egp numeric(12, 2),
  add column if not exists paid_by uuid references auth.users (id) on delete set null,
  add column if not exists paid_by_name text,
  add column if not exists closed_at timestamptz,
  add column if not exists closed_by_name text,
  add column if not exists ledger_entry_id uuid references public.ledger_entries (id) on delete restrict;

create unique index if not exists affiliate_withdrawals_code_key on public.affiliate_withdrawals (code);
create unique index if not exists affiliate_withdrawals_reference_key
  on public.affiliate_withdrawals (lower(reference)) where reference is not null;
create unique index if not exists affiliate_withdrawals_one_open
  on public.affiliate_withdrawals (affiliate_id) where status = 'pending' and from_app;

comment on column public.affiliate_withdrawals.from_app is 'Asked from the app (real money). Demo rows are false and never post to the ledger.';

-- 2) Access: read only; every change goes through the functions below -------------------------------------------
revoke all on public.affiliate_withdrawals from anon, authenticated;
grant select on public.affiliate_withdrawals to authenticated;

drop policy if exists affiliate_withdrawals_admin_all on public.affiliate_withdrawals;
drop policy if exists affiliate_withdrawals_read on public.affiliate_withdrawals;
create policy affiliate_withdrawals_read on public.affiliate_withdrawals
  for select to authenticated
  using (public.is_platform_admin() or affiliate_id = public.current_affiliate_id());

-- 3) Asking ----------------------------------------------------------------------------------------------------
create or replace function public.request_affiliate_withdrawal(p_amount numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_aff public.affiliates%rowtype;
  v_amount numeric(12, 2) := round(coalesce(p_amount, 0), 2);
  v_balance numeric;
  v_min numeric;
  v_w public.affiliate_withdrawals%rowtype;
begin
  select * into v_aff from public.affiliates a where a.id = public.require_affiliate_id() for update;
  if v_aff.status <> 'active' then
    raise exception 'affiliate_not_active' using errcode = '22023';
  end if;
  if v_aff.payout_method not in ('vf', 'ip') or v_aff.payout_account is null then
    raise exception 'no_payout_account' using errcode = '22023';
  end if;
  if exists (select 1 from public.affiliate_withdrawals w where w.affiliate_id = v_aff.id and w.status = 'pending') then
    raise exception 'withdrawal_pending' using errcode = '22023';
  end if;

  perform public.release_affiliate_commissions();
  v_balance := (public.affiliate_balance(v_aff.id) ->> 'balance')::numeric;
  v_min := coalesce((select s.min_withdraw_egp from public.commission_settings s where s.id = 'default'), 200);

  if v_amount < v_min then
    raise exception 'below_minimum' using errcode = '22023', detail = v_min::text;
  end if;
  if v_amount > v_balance then
    raise exception 'insufficient_balance' using errcode = '22023', detail = greatest(v_balance, 0)::text;
  end if;

  insert into public.affiliate_withdrawals (
    code, affiliate_id, amount_egp, method, account_masked, payout_account, status, risk_flag,
    from_app, balance_before_egp, requested_at
  ) values (
    'WD-' || nextval('public.affiliate_withdrawal_seq'), v_aff.id, v_amount, v_aff.payout_method::public.withdrawal_method,
    public.mask_payout_account(v_aff.payout_account), v_aff.payout_account, 'pending',
    coalesce(cardinality(v_aff.flags), 0) > 0, true, v_balance, now()
  )
  returning * into v_w;

  return jsonb_build_object(
    'id', v_w.id, 'code', v_w.code, 'amount', v_w.amount_egp, 'method', v_w.method,
    'account', v_w.account_masked, 'status', v_w.status, 'requestedAt', v_w.requested_at
  );
end;
$$;

revoke all on function public.request_affiliate_withdrawal(numeric) from public, anon;
grant execute on function public.request_affiliate_withdrawal(numeric) to authenticated;

create or replace function public.cancel_my_withdrawal(p_withdrawal uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.affiliate_withdrawals w
     set status = 'cancelled', closed_at = now(), closed_by_name = 'البيّاع', rejection_reason = 'إلغاء من البيّاع',
         updated_at = now()
   where w.id = p_withdrawal and w.affiliate_id = public.require_affiliate_id() and w.status = 'pending';
  if not found then
    raise exception 'withdrawal_not_found' using errcode = '22023';
  end if;
  return true;
end;
$$;

revoke all on function public.cancel_my_withdrawal(uuid) from public, anon;
grant execute on function public.cancel_my_withdrawal(uuid) to authenticated;

create or replace function public.my_affiliate_withdrawals()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', w.id, 'code', w.code, 'amount', w.amount_egp, 'method', w.method, 'account', w.account_masked,
           'status', w.status, 'reference', w.reference, 'reason', w.rejection_reason,
           'requestedAt', w.requested_at, 'paidAt', w.paid_at
         ) order by w.requested_at desc), '[]'::jsonb)
    from public.affiliate_withdrawals w
   where w.affiliate_id = public.require_affiliate_id();
$$;

revoke all on function public.my_affiliate_withdrawals() from public, anon;
grant execute on function public.my_affiliate_withdrawals() to authenticated;

-- 4) Sending (Super Admin) ---------------------------------------------------------------------------------------
create or replace function public.pay_affiliate_withdrawal(p_withdrawal uuid, p_reference text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_w public.affiliate_withdrawals%rowtype;
  v_aff public.affiliates%rowtype;
  v_ref text := nullif(btrim(coalesce(p_reference, '')), '');
  v_left numeric;
  v_entry uuid;
begin
  if not public.is_super_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_w from public.affiliate_withdrawals w where w.id = p_withdrawal for update;
  if not found then
    raise exception 'withdrawal_not_found' using errcode = '22023';
  end if;
  if v_w.status <> 'pending' then
    raise exception 'withdrawal_closed' using errcode = '22023';
  end if;
  if v_ref is null or length(v_ref) < 3 or length(v_ref) > 60 then
    raise exception 'reference_required' using errcode = '22023';
  end if;
  if exists (select 1 from public.affiliate_withdrawals w where lower(w.reference) = lower(v_ref)) then
    raise exception 'reference_taken' using errcode = '22023';
  end if;

  select * into v_aff from public.affiliates a where a.id = v_w.affiliate_id for update;
  if v_w.from_app then
    if v_aff.status <> 'active' then
      raise exception 'affiliate_not_active' using errcode = '22023';
    end if;
    -- A late return may have lowered the balance since the request: never send more than is owed.
    perform public.release_affiliate_commissions();
    v_left := (public.affiliate_balance(v_aff.id) ->> 'balance')::numeric;  -- already net of this request
    if v_left < 0 then
      raise exception 'insufficient_balance' using errcode = '22023', detail = (v_w.amount_egp + v_left)::text;
    end if;

    v_entry := public.ledger_post('affiliate_payout', null, null,
      format('سحب %s · %s (%s) · مرجع التحويل %s', v_w.code, v_aff.name, v_aff.code, v_ref),
      jsonb_build_array(
        jsonb_build_object('account', 'affiliate_payable', 'affiliate_id', v_aff.id, 'debit', v_w.amount_egp),
        jsonb_build_object('account', case v_w.method when 'vf' then 'cash_wallet' else 'cash_instapay' end,
          'credit', v_w.amount_egp)
      ));
  end if;

  update public.affiliate_withdrawals w
     set status = 'withdrawn', paid_at = now(), reference = v_ref, paid_by = auth.uid(), paid_by_name = public.admin_name(),
         closed_at = now(), closed_by_name = public.admin_name(), rejection_reason = null, ledger_entry_id = v_entry,
         updated_at = now()
   where w.id = v_w.id;

  return jsonb_build_object(
    'code', v_w.code,
    'entry', (select e.code from public.ledger_entries e where e.id = v_entry)
  );
end;
$$;

revoke all on function public.pay_affiliate_withdrawal(uuid, text) from public, anon;
grant execute on function public.pay_affiliate_withdrawal(uuid, text) to authenticated;

-- 5) Rejecting (Super Admin or finance edit) ---------------------------------------------------------------------
create or replace function public.reject_affiliate_withdrawal(p_withdrawal uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not (public.is_super_admin() or public.admin_section_access('finance') = 'edit') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_reason is null or length(v_reason) < 5 or length(v_reason) > 300 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  update public.affiliate_withdrawals w
     set status = 'cancelled', rejection_reason = v_reason, closed_at = now(), closed_by_name = public.admin_name(),
         updated_at = now()
   where w.id = p_withdrawal and w.status = 'pending';
  if not found then
    raise exception 'withdrawal_not_found' using errcode = '22023';
  end if;
  return true;
end;
$$;

revoke all on function public.reject_affiliate_withdrawal(uuid, text) from public, anon;
grant execute on function public.reject_affiliate_withdrawal(uuid, text) to authenticated;

-- 6) Balance counts only real requests ----------------------------------------------------------------------------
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
     where affiliate_id = p_affiliate and from_app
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
