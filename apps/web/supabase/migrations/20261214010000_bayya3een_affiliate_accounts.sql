-- Phase 3 · step 1: an affiliate (بيّاع) belongs to one signed-in account.
--
-- * register_affiliate now needs a session: the affiliate row is tied to auth.uid(), one per account.
-- * Payout by mobile wallet (vf) or InstaPay (ip), with the account kept for the transfer and a masked copy.
-- * Starter is free and never ends. Pro and Elite are paid 90-day memberships (affiliate_checkout), and the
--   affiliate falls back to Starter when they end (affiliate_tier, daily job).
-- * The affiliate reads only their own row, subscription and payments; writes go through functions.

-- 1) Account link and payout account -------------------------------------------------------------------------
alter table public.affiliates
  add column if not exists auth_user_id uuid unique references auth.users (id) on delete set null,
  add column if not exists payout_account text,
  add column if not exists payout_account_masked text;

comment on column public.affiliates.auth_user_id is 'The account this affiliate signs in with (one affiliate per account).';
comment on column public.affiliates.payout_account is 'Full wallet number or InstaPay address, for the transfer. Shown to finance only.';

create or replace function public.current_affiliate_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select a.id from public.affiliates a where a.auth_user_id = auth.uid() and auth.uid() is not null;
$$;

create or replace function public.require_affiliate_id()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  v_id := public.current_affiliate_id();
  if v_id is null then
    raise exception 'not_an_affiliate' using errcode = '42501';
  end if;
  return v_id;
end;
$$;

revoke all on function public.current_affiliate_id(), public.require_affiliate_id() from public, anon;
grant execute on function public.current_affiliate_id(), public.require_affiliate_id() to authenticated;

-- Masks a wallet number (010 •••• 1234) or an InstaPay address (ah•••@instapay).
create or replace function public.mask_payout_account(p_account text)
returns text
language sql
immutable
as $$
  select case
    when p_account is null then null
    when p_account ~ '^01[0-9]{9}$' then substr(p_account, 1, 3) || ' •••• ' || substr(p_account, 8, 4)
    when position('@' in p_account) > 0
      then left(p_account, 2) || '•••' || substr(p_account, position('@' in p_account))
    else left(p_account, 2) || '•••' || right(p_account, 2)
  end;
$$;

-- Validates and normalises a payout account for a method: 'vf' = Egyptian mobile wallet, 'ip' = InstaPay
-- address (name@instapay) or the mobile number linked to InstaPay.
create or replace function public.normalize_payout_account(p_method text, p_account text)
returns text
language plpgsql
immutable
as $$
declare
  v text := lower(btrim(coalesce(p_account, '')));
begin
  if p_method = 'vf' then
    v := regexp_replace(v, '\D', '', 'g');
    if v !~ '^01[0125][0-9]{8}$' then
      raise exception 'invalid_payout_account' using errcode = '22023';
    end if;
  elsif p_method = 'ip' then
    if v ~ '^[0-9 +-]+$' then
      v := regexp_replace(v, '\D', '', 'g');
      if v !~ '^01[0125][0-9]{8}$' then
        raise exception 'invalid_payout_account' using errcode = '22023';
      end if;
    elsif v !~ '^[a-z0-9._-]{2,40}@instapay$' then
      raise exception 'invalid_payout_account' using errcode = '22023';
    end if;
  else
    raise exception 'invalid_payout_method' using errcode = '22023';
  end if;
  return v;
end;
$$;

-- 2) Registration ---------------------------------------------------------------------------------------------
drop function if exists public.register_affiliate(text, text, text, text);

create function public.register_affiliate(
  p_name text,
  p_phone text,
  p_governorate text,
  p_payout_method text,
  p_payout_account text
)
returns table (code text, status public.affiliate_status)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_account text;
  v_code text;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if exists (select 1 from public.affiliates a where a.auth_user_id = auth.uid()) then
    raise exception 'already_affiliate' using errcode = '23505';
  end if;
  if char_length(v_name) < 3 or char_length(v_name) > 80 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if v_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  if p_payout_method not in ('vf', 'ip') then
    raise exception 'invalid_payout_method' using errcode = '22023';
  end if;
  v_account := public.normalize_payout_account(p_payout_method, p_payout_account);
  if exists (select 1 from public.affiliates a where a.phone_hash = md5(v_phone)) then
    raise exception 'phone_taken' using errcode = '23505';
  end if;

  loop
    v_code := 'BY' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from public.affiliates a where a.code = v_code);
  end loop;

  insert into public.affiliates (
    code, name, phone_masked, phone_hash, governorate, payout_method, payout_account, payout_account_masked,
    status, membership_tier, auth_user_id
  ) values (
    v_code, v_name, substr(v_phone, 1, 3) || ' •••• ' || substr(v_phone, 8, 4), md5(v_phone),
    nullif(btrim(coalesce(p_governorate, '')), ''), p_payout_method, v_account, public.mask_payout_account(v_account),
    'pending', 'starter', auth.uid()
  );

  return query select v_code, 'pending'::public.affiliate_status;
end;
$$;

revoke all on function public.register_affiliate(text, text, text, text, text) from public, anon;
grant execute on function public.register_affiliate(text, text, text, text, text) to authenticated;

-- 3) Membership: Starter free forever, Pro and Elite paid ------------------------------------------------------
update public.subscription_packages
   set price_egp = 0,
       features = array['توليد لينكات بدون حد', 'لوحة أرباح أساسية', 'متابعة العمولات', 'أدوات مشاركة أساسية'],
       version = version + 1,
       updated_at = now()
 where id = 'a-starter' and price_egp <> 0;

-- The affiliate's tier today: an active paid membership, else Starter.
create or replace function public.affiliate_tier(p_affiliate uuid)
returns public.affiliate_tier
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case sp.tier when 3 then 'elite' when 2 then 'pro' else 'starter' end::public.affiliate_tier
      from public.affiliates a
      join public.subscriptions s on s.party_type = 'affiliate' and s.owner_code = a.code
      join public.subscription_packages sp on sp.id = s.package_id
     where a.id = p_affiliate and s.status = 'active' and s.ends_at >= current_date and sp.price_egp > 0
     order by sp.tier desc
     limit 1
  ), 'starter'::public.affiliate_tier);
$$;

revoke all on function public.affiliate_tier(uuid) from public, anon;
grant execute on function public.affiliate_tier(uuid) to authenticated;

-- Pro or Elite: new, renew (adds 90 days from the end) or upgrade (pays the difference for the days left).
-- Payment is recorded like the merchant subscriptions for now (no live payment collection yet).
create or replace function public.affiliate_checkout(p_package text, p_mode text, p_method text)
returns table (invoice_code text, package_name text, amount_egp numeric, ends_at date)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_aff public.affiliates%rowtype;
  v_s public.subscriptions%rowtype;
  v_pkg public.subscription_packages%rowtype;
  v_left int;
  v_amount numeric;
  v_inv text;
  v_what text;
  v_kind public.payment_kind;
  v_from date;
  v_end date;
  v_sub_id uuid;
  v_sub_code text;
begin
  select * into v_aff from public.affiliates a where a.id = public.require_affiliate_id();
  if v_aff.status <> 'active' then
    raise exception 'affiliate_not_active' using errcode = '22023';
  end if;
  if p_mode not in ('new', 'renew', 'upgrade') then
    raise exception 'invalid_mode' using errcode = '22023';
  end if;
  if p_method not in ('vf', 'ip') then
    raise exception 'invalid_method' using errcode = '22023';
  end if;

  select * into v_s from public.subscriptions s
   where s.party_type = 'affiliate' and s.owner_code = v_aff.code
   order by s.ends_at desc limit 1;
  v_left := case when v_s.id is null then null else v_s.ends_at - current_date end;

  if p_mode = 'renew' then
    if v_s.id is null then raise exception 'no_subscription' using errcode = '22023'; end if;
    select * into v_pkg from public.subscription_packages sp where sp.id = v_s.package_id;
  else
    select * into v_pkg from public.subscription_packages sp
     where sp.id = p_package and sp.party_type = 'affiliate' and sp.is_active;
    if not found then raise exception 'invalid_package' using errcode = '22023'; end if;
  end if;
  if v_pkg.price_egp <= 0 then
    raise exception 'starter_is_free' using errcode = '22023';
  end if;

  select 'INV-' || to_char(current_date, 'YYYY') || '-'
         || (coalesce(max(substring(p.invoice_code from '-([0-9]+)$')::int), 40200) + 1)
    into v_inv from public.subscription_payments p;

  if p_mode = 'new' then
    if v_s.id is not null and v_s.status = 'active' and v_left >= 0 then
      raise exception 'already_subscribed' using errcode = '22023';
    end if;
    if v_s.id is not null and v_s.status = 'active' then
      update public.subscriptions s set status = 'expired', updated_at = now() where s.id = v_s.id;
    end if;
    v_amount := v_pkg.price_egp;
    v_kind := 'new';
    v_what := 'اشتراك ' || v_pkg.name_en;
    v_end := current_date + v_pkg.days;
    select 'SUB-A-' || (coalesce(max(substring(s.code from '^SUB-A-([0-9]+)$')::int), 0) + 1)
      into v_sub_code from public.subscriptions s;
    insert into public.subscriptions (
      code, party_type, owner_code, owner_name, package_id, package_name, package_version, price_egp, days,
      product_limit, features, status, auto_renew, starts_at, ends_at, history
    ) values (
      v_sub_code, 'affiliate', v_aff.code, v_aff.name, v_pkg.id, v_pkg.name_en, v_pkg.version, v_pkg.price_egp,
      v_pkg.days, v_pkg.product_limit, v_pkg.features, 'active', false, current_date, v_end,
      jsonb_build_array(jsonb_build_object('d', current_date, 'what', v_what, 'pkg', v_pkg.name_en, 'amount', v_amount))
    )
    returning subscriptions.id into v_sub_id;

  elsif p_mode = 'renew' then
    v_amount := v_pkg.price_egp;
    v_kind := 'renewal';
    v_what := 'تجديد ' || v_pkg.name_en;
    v_from := case when v_s.status <> 'active' or v_left < 0 then current_date else v_s.ends_at end;
    v_end := v_from + v_pkg.days;
    update public.subscriptions s
       set status = 'active', package_version = v_pkg.version, price_egp = v_pkg.price_egp, days = v_pkg.days,
           features = v_pkg.features,
           starts_at = case when v_from = current_date then current_date else s.starts_at end,
           ends_at = v_end, updated_at = now(),
           history = jsonb_build_array(jsonb_build_object('d', current_date, 'what', v_what, 'pkg', v_pkg.name_en,
             'amount', v_amount)) || s.history
     where s.id = v_s.id;
    v_sub_id := v_s.id;

  else
    if v_s.id is null or v_s.status <> 'active' or v_left < 0 then
      raise exception 'no_subscription' using errcode = '22023';
    end if;
    if v_pkg.price_egp <= v_s.price_egp then
      raise exception 'invalid_package' using errcode = '22023';
    end if;
    v_amount := greatest(0, round((v_pkg.price_egp - v_s.price_egp) * v_left / v_s.days));
    v_kind := 'upgrade';
    v_what := 'ترقية من ' || v_s.package_name || ' لـ ' || v_pkg.name_en || ' (فرق الأيام الباقية)';
    v_end := v_s.ends_at;
    update public.subscriptions s
       set package_id = v_pkg.id, package_name = v_pkg.name_en, package_version = v_pkg.version,
           price_egp = v_pkg.price_egp, days = v_pkg.days, features = v_pkg.features, updated_at = now(),
           history = jsonb_build_array(jsonb_build_object('d', current_date, 'what', v_what, 'pkg', v_pkg.name_en,
             'amount', v_amount)) || s.history
     where s.id = v_s.id;
    v_sub_id := v_s.id;
  end if;

  insert into public.subscription_payments (
    invoice_code, subscription_id, owner_code, owner_name, party_type, package_name, kind, amount_egp, method,
    status, note, paid_at
  ) values (
    v_inv, v_sub_id, v_aff.code, v_aff.name, 'affiliate', v_pkg.name_en, v_kind, v_amount, p_method,
    'paid', v_what || ' · دفع تجريبي من تطبيق البيّاع', current_date
  );

  update public.affiliates a set membership_tier = public.affiliate_tier(a.id), updated_at = now()
   where a.id = v_aff.id;

  return query select v_inv, v_pkg.name_en::text, v_amount, v_end;
end;
$$;

revoke all on function public.affiliate_checkout(text, text, text) from public, anon;
grant execute on function public.affiliate_checkout(text, text, text) to authenticated;

-- Daily: memberships that ended go back to Starter (links keep working: Starter is free).
create or replace function public.refresh_affiliate_tiers()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n int;
begin
  update public.subscriptions s set status = 'expired', updated_at = now()
   where s.party_type = 'affiliate' and s.status = 'active' and s.ends_at < current_date;
  update public.affiliates a set membership_tier = public.affiliate_tier(a.id), updated_at = now()
   where a.membership_tier is distinct from public.affiliate_tier(a.id);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.refresh_affiliate_tiers() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'bayya3een-affiliate-tiers';
    perform cron.schedule('bayya3een-affiliate-tiers', '10 0 * * *', 'select public.refresh_affiliate_tiers()');
  end if;
end $$;

-- 4) What the affiliate app reads -----------------------------------------------------------------------------
create or replace function public.affiliate_me()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_aff public.affiliates%rowtype;
  v_sub public.subscriptions%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select * into v_aff from public.affiliates a where a.auth_user_id = auth.uid();
  if not found then
    return null;
  end if;
  select * into v_sub from public.subscriptions s
   where s.party_type = 'affiliate' and s.owner_code = v_aff.code
   order by s.ends_at desc limit 1;
  return jsonb_build_object(
    'id', v_aff.id,
    'code', v_aff.code,
    'name', v_aff.name,
    'phoneMasked', v_aff.phone_masked,
    'governorate', v_aff.governorate,
    'status', v_aff.status,
    'suspendReason', v_aff.suspend_reason,
    'joinedAt', v_aff.joined_at,
    'payoutMethod', v_aff.payout_method,
    'payoutAccount', v_aff.payout_account_masked,
    'tier', public.affiliate_tier(v_aff.id),
    'membership', case when v_sub.id is null then null else jsonb_build_object(
      'code', v_sub.code, 'packageId', v_sub.package_id, 'package', v_sub.package_name, 'price', v_sub.price_egp,
      'days', v_sub.days, 'status', v_sub.status, 'startsAt', v_sub.starts_at, 'endsAt', v_sub.ends_at,
      'history', v_sub.history) end
  );
end;
$$;

revoke all on function public.affiliate_me() from public, anon;
grant execute on function public.affiliate_me() to authenticated;

-- 5) Access ----------------------------------------------------------------------------------------------------
-- Nobody signed out touches affiliate data; signed-in writes go through the functions above (the admin
-- panel keeps its own policy).
revoke all on public.affiliates, public.affiliate_withdrawals from anon;

drop policy if exists affiliates_self_select on public.affiliates;
create policy affiliates_self_select on public.affiliates
  for select to authenticated using (auth_user_id = auth.uid());

drop policy if exists subscriptions_affiliate_select on public.subscriptions;
create policy subscriptions_affiliate_select on public.subscriptions
  for select to authenticated
  using (party_type = 'affiliate'
         and owner_code = (select a.code from public.affiliates a where a.id = public.current_affiliate_id()));

drop policy if exists subscription_payments_affiliate_select on public.subscription_payments;
create policy subscription_payments_affiliate_select on public.subscription_payments
  for select to authenticated
  using (party_type = 'affiliate'
         and owner_code = (select a.code from public.affiliates a where a.id = public.current_affiliate_id()));
