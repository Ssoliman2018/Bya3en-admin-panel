-- Bayya3een phase 3 · seller mode on real data.
-- What the seller app reads and does beyond the earlier affiliate migrations:
--   1) changing the payout account (a recent change flags the next withdrawals for review);
--   2) commissions and links carry what the screens show (order code, picture, sales per link);
--   3) daily clicks, orders and earnings for the charts;
--   4) the membership: Starter is free, Pro and Elite are paid tools.

-- 1) Payout account ----------------------------------------------------------------------------------------------
alter table public.affiliates add column if not exists payout_changed_at timestamptz;

comment on column public.affiliates.payout_changed_at is
  'Last time the affiliate changed the payout account from the app. Withdrawals within 72 hours of it are flagged.';

create or replace function public.update_my_payout(p_method text, p_account text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_aff public.affiliates%rowtype;
  v_account text;
begin
  select * into v_aff from public.affiliates a where a.id = public.require_affiliate_id() for update;
  if v_aff.status not in ('active', 'pending') then
    raise exception 'affiliate_not_active' using errcode = '22023';
  end if;
  if p_method not in ('vf', 'ip') then
    raise exception 'invalid_payout_method' using errcode = '22023';
  end if;
  -- A waiting withdrawal goes to the account it was asked for; change it after.
  if exists (select 1 from public.affiliate_withdrawals w where w.affiliate_id = v_aff.id and w.status = 'pending') then
    raise exception 'withdrawal_pending' using errcode = '22023';
  end if;
  v_account := public.normalize_payout_account(p_method, p_account);
  if v_aff.payout_method::text is distinct from p_method or v_aff.payout_account is distinct from v_account then
    update public.affiliates a
       set payout_method = p_method,
           payout_account = v_account,
           payout_account_masked = public.mask_payout_account(v_account),
           payout_changed_at = now(),
           updated_at = now()
     where a.id = v_aff.id;
  end if;
  return jsonb_build_object('payoutMethod', p_method, 'payoutAccount', public.mask_payout_account(v_account));
end;
$$;

revoke all on function public.update_my_payout(text, text) from public, anon;
grant execute on function public.update_my_payout(text, text) to authenticated;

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
    coalesce(cardinality(v_aff.flags), 0) > 0
      or coalesce(v_aff.payout_changed_at > now() - interval '72 hours', false),
    true, v_balance, now()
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

-- 2) Commissions and links, as the screens show them -------------------------------------------------------------
create or replace function public.product_cover(p_product uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select m.url from public.product_media m where m.product_id = p_product order by m.sort_order, m.created_at limit 1;
$$;

revoke all on function public.product_cover(uuid) from public, anon, authenticated;

create or replace function public.my_affiliate_commissions(p_limit integer default 50, p_before timestamptz default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(x order by x ->> 'createdAt' desc), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'id', c.id,
        'status', c.status,
        'orderCode', o.code,
        'productId', c.product_id,
        'productName', oi.product_name_ar,
        'imageUrl', public.product_cover(c.product_id),
        'options', oi.options_ar,
        'qty', c.qty,
        'returnedQty', c.returned_qty,
        'listPrice', oi.list_price_egp,
        'pct', c.affiliate_pct,
        'amount', public.commission_value(c),
        'originalAmount', c.amount_egp,
        'governorate', coalesce(g.name_ar, o.governorate),
        'channel', l.channel,
        'returnOpen', exists (
          select 1 from public.order_return_items ri
            join public.order_returns r on r.id = ri.return_id
           where ri.order_item_id = c.order_item_id and r.status in ('requested', 'approved')),
        'createdAt', c.created_at,
        'confirmedAt', c.confirmed_at,
        'availableAt', c.available_at,
        'closedAt', c.closed_at,
        'note', c.note
      ) as x
        from public.affiliate_commissions c
        join public.order_items oi on oi.id = c.order_item_id
        join public.orders o on o.id = c.order_id
        left join public.governorates g on g.id = o.governorate
        left join public.affiliate_links l on l.id = c.link_id
       where c.affiliate_id = public.require_affiliate_id()
         and (p_before is null or c.created_at < p_before)
       order by c.created_at desc
       limit least(greatest(coalesce(p_limit, 50), 1), 200)
    ) t;
$$;

create or replace function public.my_affiliate_links()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(x order by x ->> 'createdAt' desc), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'id', l.id,
        'code', l.code,
        'path', '/l/' || l.code,
        'channel', l.channel,
        'active', l.is_active and public.product_promotable(l.product_id),
        'createdAt', l.created_at,
        'productId', p.id,
        'productName', p.name_ar,
        'imageUrl', public.product_cover(p.id),
        'price', p.price_egp,
        'sharePct', public.affiliate_share_pct(p.id),
        'clicks', (select count(*) from public.link_clicks c where c.link_id = l.id and not c.is_duplicate and not c.is_self),
        'clicks7d', (select count(*) from public.link_clicks c where c.link_id = l.id and not c.is_duplicate
                       and not c.is_self and c.clicked_at >= now() - interval '7 days'),
        'lastClickAt', (select max(c.clicked_at) from public.link_clicks c where c.link_id = l.id and not c.is_self),
        'orders', (select count(distinct m.order_id) from public.affiliate_commissions m
                    where m.link_id = l.id and m.status not in ('cancelled', 'reversed')),
        'expected', (select coalesce(sum(public.commission_value(m)), 0) from public.affiliate_commissions m
                      where m.link_id = l.id and m.status in ('pending', 'confirmed')),
        'earned', (select coalesce(sum(public.commission_value(m)), 0) from public.affiliate_commissions m
                    where m.link_id = l.id and m.status = 'available')
      ) as x
        from public.affiliate_links l
        join public.products p on p.id = l.product_id
       where l.affiliate_id = public.require_affiliate_id()
    ) t;
$$;

-- 3) Charts: one row per Cairo day, oldest first ------------------------------------------------------------------
create or replace function public.my_affiliate_daily(p_days integer default 90)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with me as (select public.require_affiliate_id() as id),
  d as (
    select generate_series(
      (now() at time zone 'Africa/Cairo')::date - (least(greatest(coalesce(p_days, 90), 1), 366) - 1),
      (now() at time zone 'Africa/Cairo')::date,
      interval '1 day')::date as day
  ),
  k as (
    select (c.clicked_at at time zone 'Africa/Cairo')::date as day, count(*) as n
      from public.link_clicks c
      join public.affiliate_links l on l.id = c.link_id
     where l.affiliate_id = (select id from me) and not c.is_duplicate and not c.is_self
       and c.clicked_at >= now() - make_interval(days => least(greatest(coalesce(p_days, 90), 1), 366) + 1)
     group by 1
  ),
  o as (
    select (m.created_at at time zone 'Africa/Cairo')::date as day,
           count(distinct m.order_id) as orders,
           coalesce(sum(public.commission_value(m)), 0) as earned
      from public.affiliate_commissions m
     where m.affiliate_id = (select id from me) and m.status not in ('cancelled', 'reversed')
       and m.created_at >= now() - make_interval(days => least(greatest(coalesce(p_days, 90), 1), 366) + 1)
     group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'day', d.day, 'clicks', coalesce(k.n, 0), 'orders', coalesce(o.orders, 0), 'earned', coalesce(o.earned, 0)
         ) order by d.day), '[]'::jsonb)
    from d
    left join k on k.day = d.day
    left join o on o.day = d.day;
$$;

revoke all on function public.my_affiliate_daily(integer) from public, anon;
grant execute on function public.my_affiliate_daily(integer) to authenticated;

-- 4) Membership: the paid package in force (if any), the last paid one, and the invoices -------------------------
create or replace function public.my_affiliate_membership()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with a as (select * from public.affiliates x where x.id = public.require_affiliate_id()),
  subs as (
    select s.*, sp.tier
      from public.subscriptions s
      join public.subscription_packages sp on sp.id = s.package_id
     where s.party_type = 'affiliate' and s.owner_code = (select code from a) and sp.price_egp > 0
  ),
  cur as (
    select * from subs where status = 'active' and ends_at >= current_date order by tier desc, ends_at desc limit 1
  ),
  last as (select * from subs order by ends_at desc limit 1)
  select jsonb_build_object(
    'current', (select jsonb_build_object(
        'code', code, 'packageId', package_id, 'tier', tier, 'package', package_name, 'price', price_egp, 'days', days,
        'startsAt', starts_at, 'endsAt', ends_at, 'history', history) from cur),
    'last', (select jsonb_build_object(
        'packageId', package_id, 'tier', tier, 'package', package_name, 'price', price_egp, 'days', days,
        'startsAt', starts_at, 'endsAt', ends_at, 'status', status, 'history', history) from last),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'invoice', p.invoice_code, 'kind', p.kind, 'package', p.package_name, 'amount', p.amount_egp,
               'method', p.method, 'status', p.status, 'paidAt', coalesce(p.paid_at, p.created_at::date))
             order by p.created_at desc)
        from (select * from public.subscription_payments sp2
               where sp2.party_type = 'affiliate' and sp2.owner_code = (select code from a)
               order by sp2.created_at desc limit 30) p), '[]'::jsonb)
  );
$$;

revoke all on function public.my_affiliate_membership() from public, anon;
grant execute on function public.my_affiliate_membership() to authenticated;

-- 5) Name and governorate from the account screen ------------------------------------------------------------------
-- The phone stays as registered (support changes it); the payout account has its own function above.
create or replace function public.update_my_affiliate_profile(p_name text, p_governorate text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_gov text := nullif(btrim(coalesce(p_governorate, '')), '');
  v_id uuid := public.require_affiliate_id();
begin
  if char_length(v_name) < 3 or char_length(v_name) > 60 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if v_gov is not null and char_length(v_gov) > 40 then
    raise exception 'invalid_governorate' using errcode = '22023';
  end if;
  update public.affiliates a set name = v_name, governorate = v_gov, updated_at = now() where a.id = v_id;
  return jsonb_build_object('name', v_name, 'governorate', v_gov);
end;
$$;

revoke all on function public.update_my_affiliate_profile(text, text) from public, anon;
grant execute on function public.update_my_affiliate_profile(text, text) to authenticated;

-- 6) The seller's share for a page of products (the promote catalogue) ------------------------------------------
-- Only products a link can be made for; the rest are left out.
create or replace function public.affiliate_shares(p_products uuid[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_object_agg(p.id, public.affiliate_share_pct(p.id)), '{}'::jsonb)
    from unnest((coalesce(p_products, '{}'::uuid[]))[1:200]) as x(id)
    join public.products p on p.id = x.id
   where public.product_promotable(p.id);
$$;

revoke all on function public.affiliate_shares(uuid[]) from public, anon;
grant execute on function public.affiliate_shares(uuid[]) to authenticated;
