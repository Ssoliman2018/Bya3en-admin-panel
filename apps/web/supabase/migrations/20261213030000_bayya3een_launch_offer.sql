-- Bayya3een · phase 2: launch offer.
-- The first `merchant_free_trial_count` merchants (default 50) who subscribe get
-- `merchant_free_trial_months` (default 3) free on the package they pick; it then renews at the normal price.
-- A merchant whose registration is rejected gives the slot back.

alter table public.merchants
  add column if not exists free_trial_no int,
  add column if not exists free_trial_ends date;

comment on column public.merchants.free_trial_no is 'Order in the launch offer (1..N); null if the merchant paid.';

-- Slots in use: claimed by a merchant who was not rejected.
create or replace function public.launch_offer_used()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int from public.merchants m where m.free_trial_no is not null and m.status <> 'rejected';
$$;

-- Claim a launch-offer slot for a merchant's first subscription. Returns the slot number and the date the free
-- period ends, or nulls when the offer is full. Serialised with an advisory lock so two merchants never get the
-- same last slot. Records the slot on the merchant.
create or replace function public.launch_offer_claim(p_merchant uuid, out slot int, out months int, out ends date)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total int;
begin
  perform pg_advisory_xact_lock(hashtext('bayya3een_launch_offer'));
  select coalesce(ps.merchant_free_trial_count, 50), coalesce(ps.merchant_free_trial_months, 3)
    into v_total, months from public.platform_settings ps limit 1;
  v_total := coalesce(v_total, 50);
  months := coalesce(months, 3);
  if public.launch_offer_used() >= v_total
     or exists (select 1 from public.merchants m where m.id = p_merchant and m.free_trial_no is not null) then
    slot := null; months := null; ends := null;
    return;
  end if;
  slot := coalesce((select max(m.free_trial_no) from public.merchants m), 0) + 1;
  ends := (current_date + make_interval(months => months))::date;
  update public.merchants m set free_trial_no = slot, free_trial_ends = ends where m.id = p_merchant;
end;
$$;

revoke all on function public.launch_offer_used() from public, anon, authenticated;
revoke all on function public.launch_offer_claim(uuid) from public, anon, authenticated;

-- What the signup and subscription pages show: is the offer still open and how many slots are left.
create or replace function public.merchant_launch_offer()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_total int;
  v_months int;
  v_used int := public.launch_offer_used();
begin
  select coalesce(ps.merchant_free_trial_count, 50), coalesce(ps.merchant_free_trial_months, 3)
    into v_total, v_months from public.platform_settings ps limit 1;
  v_total := coalesce(v_total, 50);
  v_months := coalesce(v_months, 3);
  -- myTrialEnds: for a signed-in merchant on the offer, the last free day (an upgrade before it is free).
  return jsonb_build_object('open', v_used < v_total, 'left', greatest(v_total - v_used, 0), 'total', v_total,
    'months', v_months,
    'myTrialEnds', (select m.free_trial_ends from public.merchants m
                    where auth.uid() is not null and m.id = public.current_merchant_id() and m.free_trial_no is not null));
end;
$$;

grant execute on function public.merchant_launch_offer() to anon, authenticated;

drop function if exists public.merchant_subscribe(uuid, text, text, text);
create function public.merchant_subscribe(p_merchant uuid, p_package text, p_method text, p_promo text,
  p_expect_free boolean default false)
 RETURNS TABLE(invoice_code text, subscription_code text, package_name text, amount_egp numeric, product_limit integer, starts_at date, ends_at date, free_trial boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_merchant merchants;
  v_pkg subscription_packages;
  v_promo subscription_promos;
  v_amount numeric;
  v_sub_id uuid;
  v_sub_code text;
  v_inv text;
  v_what text := 'اشتراك جديد';
  v_trial_no int;
  v_months int;
  v_end date;
  v_end2 date;
begin
  p_merchant := public.require_merchant_id();
  select * into v_merchant from merchants m where m.id = p_merchant;
  if not found or v_merchant.status <> 'pending' then
    raise exception 'invalid_merchant' using errcode = '22023';
  end if;
  if exists (select 1 from subscriptions s where s.party_type = 'merchant' and s.owner_code = p_merchant::text) then
    raise exception 'already_subscribed' using errcode = '23505';
  end if;
  select * into v_pkg from subscription_packages sp
    where sp.id = p_package and sp.party_type = 'merchant' and sp.is_active;
  if not found then
    raise exception 'invalid_package' using errcode = '22023';
  end if;
  if p_method not in ('card', 'vf', 'ip', 'fawry') then
    raise exception 'invalid_method' using errcode = '22023';
  end if;

  v_amount := v_pkg.price_egp;
  v_end := current_date + v_pkg.days;

  -- Launch offer: the first N merchants who subscribe get M months free on the package they pick.
  -- After that the subscription renews at the package's normal price. A rejected merchant gives the slot back.
  select c.slot, c.months, c.ends into v_trial_no, v_months, v_end2 from public.launch_offer_claim(p_merchant) c;
  if v_trial_no is not null then
    v_amount := 0;
    v_end := v_end2;
    v_what := 'عرض الإطلاق: أول ' || v_months || ' شهور ببلاش (تاجر رقم ' || v_trial_no || ')';
    p_promo := null;
    p_method := 'launch_offer';
  elsif p_expect_free then
    -- The page showed the offer but the last slot went in the meantime: do not charge without the merchant seeing it.
    raise exception 'launch_offer_full' using errcode = '22023';
  end if;

  if nullif(btrim(coalesce(p_promo, '')), '') is not null then
    select * into v_promo from subscription_promos sp
      where sp.code = upper(btrim(p_promo)) and sp.is_active and sp.ends_at >= current_date
        and sp.applies in ('all', 'merchant');
    if not found then
      raise exception 'invalid_promo' using errcode = '22023';
    end if;
    v_amount := round(v_amount * (100 - v_promo.pct) / 100);
    v_what := v_what || ' (كود ' || v_promo.code || ' -' || trim(to_char(v_promo.pct, 'FM990')) || '%)';
    update subscription_promos sp set uses = sp.uses + 1 where sp.code = v_promo.code;
  end if;

  select 'SUB-M-' || (coalesce(max(substring(s.code from '^SUB-M-([0-9]+)$')::int), 0) + 1)
    into v_sub_code from subscriptions s;
  select 'INV-' || to_char(current_date, 'YYYY') || '-'
         || (coalesce(max(substring(p.invoice_code from '-([0-9]+)$')::int), 40200) + 1)
    into v_inv from subscription_payments p;

  insert into subscriptions (
    code, party_type, owner_code, owner_name, package_id, package_name, package_version, price_egp, days,
    product_limit, features, status, auto_renew, starts_at, ends_at
  ) values (
    v_sub_code, 'merchant', p_merchant::text, v_merchant.store_name, v_pkg.id, v_pkg.name_en, v_pkg.version,
    v_pkg.price_egp, v_end - current_date, v_pkg.product_limit, v_pkg.features, 'active', true, current_date,
    v_end
  )
  returning subscriptions.id into v_sub_id;

  insert into subscription_payments (
    invoice_code, subscription_id, owner_code, owner_name, party_type, package_name, kind, amount_egp, method,
    status, note, paid_at
  ) values (
    v_inv, v_sub_id, p_merchant::text, v_merchant.store_name, 'merchant', v_pkg.name_en, 'new', v_amount, p_method,
    'paid', case when v_trial_no is null then v_what || ' · دفع تجريبي من لوحة التاجر' else v_what end, current_date
  );

  update merchants m
  set requested_package_id = v_pkg.id, updated_at = now()
  where m.id = p_merchant;

  return query select v_inv, v_sub_code, v_pkg.name_en::text, v_amount, v_pkg.product_limit, current_date,
    v_end, v_trial_no is not null;
end;
$function$;

revoke all on function public.merchant_subscribe(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.merchant_subscribe(uuid, text, text, text, boolean) to authenticated;

-- The dashboard's "اشتراكي" page subscribes through merchant_checkout: same launch-offer rule.
drop function if exists public.merchant_checkout(uuid, text, text, text, text);
create function public.merchant_checkout(p_merchant uuid, p_package text, p_mode text, p_method text,
  p_promo text DEFAULT NULL::text, p_expect_free boolean default false)
 RETURNS TABLE(invoice_code text, package_name text, amount_egp numeric, ends_at date)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_m public.merchants%rowtype;
  v_s public.subscriptions%rowtype;
  v_pkg public.subscription_packages%rowtype;
  v_promo public.subscription_promos%rowtype;
  v_left int;
  v_amount numeric;
  v_inv text;
  v_what text;
  v_kind public.payment_kind;
  v_from date;
  v_sub_id uuid;
  v_sub_code text;
  v_end date;
  v_trial_no int;
  v_trial_months int;
  v_trial_end date;
begin
  p_merchant := public.require_merchant_id();
  select * into v_m from public.merchants m where m.id = p_merchant;
  if not found or v_m.status not in ('pending', 'active') then
    raise exception 'invalid_merchant';
  end if;
  if p_mode not in ('new', 'renew', 'upgrade') then
    raise exception 'invalid_mode';
  end if;
  if p_method not in ('card', 'vf', 'ip', 'fawry') then
    raise exception 'invalid_method';
  end if;

  select * into v_s from public.subscriptions s
  where s.party_type = 'merchant' and s.owner_code = p_merchant::text
  order by s.ends_at desc limit 1;
  v_left := case when v_s.id is null then null else v_s.ends_at - current_date end;

  if p_mode = 'renew' then
    if v_s.id is null then raise exception 'no_subscription'; end if;
    select * into v_pkg from public.subscription_packages sp
    where sp.id = coalesce(v_s.scheduled_package_id, v_s.package_id);
  else
    select * into v_pkg from public.subscription_packages sp
    where sp.id = p_package and sp.party_type = 'merchant' and sp.is_active;
    if not found then raise exception 'invalid_package'; end if;
  end if;

  -- Launch offer on the merchant's very first subscription (same rule as merchant_subscribe).
  if p_mode = 'new' and v_s.id is null then
    select c.slot, c.months, c.ends into v_trial_no, v_trial_months, v_trial_end from public.launch_offer_claim(p_merchant) c;
  end if;
  if v_trial_no is not null then
    p_promo := null;
    p_method := 'launch_offer';
  elsif p_expect_free then
    raise exception 'launch_offer_full' using errcode = '22023';
  end if;

  if nullif(btrim(coalesce(p_promo, '')), '') is not null and p_mode <> 'upgrade' then
    select * into v_promo from public.subscription_promos sp
    where sp.code = upper(btrim(p_promo)) and sp.is_active and sp.ends_at >= current_date
      and sp.applies in ('all', 'merchant');
    if not found then raise exception 'invalid_promo'; end if;
    update public.subscription_promos sp set uses = sp.uses + 1 where sp.code = v_promo.code;
  end if;

  select 'INV-' || to_char(current_date, 'YYYY') || '-'
         || (coalesce(max(substring(p.invoice_code from '-([0-9]+)$')::int), 40200) + 1)
    into v_inv from public.subscription_payments p;

  if p_mode = 'new' then
    if v_s.id is not null and v_s.status = 'active' and v_left >= 0 then
      raise exception 'already_subscribed';
    end if;
    v_amount := v_pkg.price_egp;
    v_what := case when v_s.id is null then 'اشتراك جديد' else 'اشتراك جديد بعد الانتهاء' end;
    v_kind := 'new';
    if v_s.id is not null and v_s.status = 'active' then
      update public.subscriptions s set status = 'expired', updated_at = now() where s.id = v_s.id;
    end if;
    select 'SUB-M-' || (coalesce(max(substring(s.code from '^SUB-M-([0-9]+)$')::int), 0) + 1)
      into v_sub_code from public.subscriptions s;
    if v_promo.code is not null then
      v_amount := round(v_amount * (100 - v_promo.pct) / 100);
      v_what := v_what || ' (كود ' || v_promo.code || ' -' || trim(to_char(v_promo.pct, 'FM990')) || '%)';
    end if;
    v_end := current_date + v_pkg.days;
    if v_trial_no is not null then
      v_amount := 0;
      v_end := v_trial_end;
      v_what := 'عرض الإطلاق: أول ' || v_trial_months || ' شهور ببلاش (تاجر رقم ' || v_trial_no || ')';
    end if;
    insert into public.subscriptions (
      code, party_type, owner_code, owner_name, package_id, package_name, package_version, price_egp, days,
      product_limit, features, status, auto_renew, starts_at, ends_at, history
    ) values (
      v_sub_code, 'merchant', p_merchant::text, v_m.store_name, v_pkg.id, v_pkg.name_en, v_pkg.version,
      v_pkg.price_egp, v_end - current_date, v_pkg.product_limit, v_pkg.features, 'active', true, current_date, v_end,
      jsonb_build_array(jsonb_build_object('d', current_date, 'what', v_what, 'pkg', v_pkg.name_en,
        'amount', v_amount))
    )
    returning subscriptions.id into v_sub_id;

  elsif p_mode = 'renew' then
    if not v_pkg.is_active then
      v_pkg.price_egp := v_s.price_egp;
      v_pkg.name_en := v_s.package_name;
      v_pkg.days := v_s.days;
      v_pkg.product_limit := v_s.product_limit;
      v_pkg.features := v_s.features;
      v_pkg.version := v_s.package_version;
    end if;
    v_amount := v_pkg.price_egp;
    v_what := case
      when v_s.scheduled_package_id is not null then 'تجديد مع تغيير الباقة لـ ' || v_pkg.name_en
      when v_pkg.price_egp <> v_s.price_egp then 'تجديد على الشروط الحالية للباقة'
      else 'تجديد' end;
    if v_promo.code is not null then
      v_amount := round(v_amount * (100 - v_promo.pct) / 100);
      v_what := v_what || ' (كود ' || v_promo.code || ' -' || trim(to_char(v_promo.pct, 'FM990')) || '%)';
    end if;
    v_kind := 'renewal';
    v_from := case when v_s.status <> 'active' or v_left < 0 then current_date else v_s.ends_at end;
    v_end := v_from + v_pkg.days;
    update public.subscriptions s
    set package_id = v_pkg.id, package_name = v_pkg.name_en, package_version = v_pkg.version,
        price_egp = v_pkg.price_egp, days = v_pkg.days, product_limit = v_pkg.product_limit,
        features = v_pkg.features, status = 'active',
        starts_at = case when v_from = current_date and (v_s.status <> 'active' or v_left < 0)
                         then current_date else s.starts_at end,
        ends_at = v_end, scheduled_package_id = null, updated_at = now(),
        history = jsonb_build_array(jsonb_build_object('d', current_date, 'what', v_what, 'pkg', v_pkg.name_en,
          'amount', v_amount)) || s.history
    where s.id = v_s.id;
    v_sub_id := v_s.id;

  else
    if v_s.id is null or v_s.status <> 'active' or v_left < 0 then raise exception 'no_subscription'; end if;
    if v_pkg.price_egp <= v_s.price_egp then raise exception 'invalid_package'; end if;
    v_amount := greatest(0, round((v_pkg.price_egp - v_s.price_egp) * v_left / v_s.days));
    v_what := 'ترقية من ' || v_s.package_name || ' لـ ' || v_pkg.name_en || ' (فرق الأيام الباقية)';
    -- The launch offer covers any package: upgrading inside the free period stays free.
    if v_m.free_trial_ends is not null and v_s.ends_at <= v_m.free_trial_ends then
      v_amount := 0;
      v_what := v_what || ' · ببلاش خلال عرض الإطلاق';
      p_method := 'launch_offer';
    end if;
    v_kind := 'upgrade';
    v_end := v_s.ends_at;
    update public.subscriptions s
    set package_id = v_pkg.id, package_name = v_pkg.name_en, package_version = v_pkg.version,
        price_egp = v_pkg.price_egp, days = v_pkg.days, product_limit = v_pkg.product_limit,
        features = v_pkg.features, scheduled_package_id = null, updated_at = now(),
        history = jsonb_build_array(jsonb_build_object('d', current_date, 'what', v_what, 'pkg', v_pkg.name_en,
          'amount', v_amount)) || s.history
    where s.id = v_s.id;
    v_sub_id := v_s.id;
  end if;

  insert into public.subscription_payments (
    invoice_code, subscription_id, owner_code, owner_name, party_type, package_name, kind, amount_egp, method,
    status, note, paid_at
  ) values (
    v_inv, v_sub_id, p_merchant::text, v_m.store_name, 'merchant', v_pkg.name_en, v_kind, v_amount, p_method,
    'paid', case when v_amount = 0 then v_what else v_what || ' · دفع تجريبي من لوحة التاجر' end, current_date
  );

  return query select v_inv, v_pkg.name_en::text, v_amount, v_end;
end;
$function$;

revoke all on function public.merchant_checkout(uuid, text, text, text, text, boolean) from public, anon;
grant execute on function public.merchant_checkout(uuid, text, text, text, text, boolean) to authenticated;
