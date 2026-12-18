/*
 * Bayya3een | بياعين — One discount per merchant product (Phase 0)
 *
 * Decision: no more two prices. The merchant gives Bayya3een one discount %
 * on each product. Per category the admin sets:
 *   - the lowest and highest discount allowed,
 *   - from a link purchase: the customer's share and Bayya3een's share
 *     (the affiliate gets the rest of the discount),
 *   - the customer discount on a direct purchase (Bayya3een keeps the rest).
 * All shares are % of the product price.
 *
 * products.commission_rate stays the affiliate's % of the price, so the
 * mobile app keeps working: for merchant products it is now computed as
 *   discount − link customer share − link Bayya3een share.
 *
 * The vendor panel still sends a seller price; it is turned into the
 * discount here, so it keeps working until it moves to sending the discount.
 *
 * Starting values keep today's behaviour exactly: limits 2.5%–15% (the old
 * commission rule) and every share 0, so each affiliate commission stays the
 * same. The team sets the real values per category from the admin panel.
 */

-- ---------------------------------------------------------------------------
-- Category limits and split
-- ---------------------------------------------------------------------------
alter table public.categories
  add column if not exists discount_min_pct numeric(5, 2) not null default 2.5,
  add column if not exists discount_max_pct numeric(5, 2) not null default 15,
  add column if not exists link_customer_pct numeric(5, 2) not null default 0,
  add column if not exists link_platform_pct numeric(5, 2) not null default 0,
  add column if not exists direct_customer_pct numeric(5, 2) not null default 0;

alter table public.categories
  drop constraint if exists categories_discount_range,
  drop constraint if exists categories_shares_non_negative,
  drop constraint if exists categories_link_shares_fit,
  drop constraint if exists categories_direct_fits,
  drop constraint if exists categories_direct_below_link;

alter table public.categories
  -- 0 < min ≤ max ≤ 90
  add constraint categories_discount_range
    check (discount_min_pct > 0 and discount_min_pct <= discount_max_pct and discount_max_pct <= 90),
  add constraint categories_shares_non_negative
    check (link_customer_pct >= 0 and link_platform_pct >= 0 and direct_customer_pct >= 0),
  -- The affiliate's share can never go negative, even at the lowest discount.
  add constraint categories_link_shares_fit
    check (link_customer_pct + link_platform_pct <= discount_min_pct),
  -- Bayya3een never pays from its own pocket on a direct purchase.
  add constraint categories_direct_fits
    check (direct_customer_pct <= discount_min_pct),
  -- A direct purchase must stay cheaper through a link, or nobody uses links.
  add constraint categories_direct_below_link
    check (direct_customer_pct < link_customer_pct or (direct_customer_pct = 0 and link_customer_pct = 0));

-- ---------------------------------------------------------------------------
-- Product discount
-- ---------------------------------------------------------------------------
alter table public.products
  add column if not exists discount_pct numeric(5, 2);

alter table public.products
  drop constraint if exists products_discount_pct_valid;
alter table public.products
  add constraint products_discount_pct_valid
    check (discount_pct is null or (discount_pct > 0 and discount_pct < 100));

comment on column public.products.discount_pct is
  'Merchant products: % of the price the merchant gives Bayya3een. The merchant receives price × (1 − discount).';
comment on column public.products.seller_price_egp is
  'Deprecated: kept in step with discount_pct (price × (1 − discount)) for the vendor panel.';

-- Seller price used to be the only input; it now only checks the two prices
-- make sense. The allowed range is per category (products_apply_discount).
create or replace function public.compute_seller_commission_pct(p_customer numeric, p_seller numeric)
returns numeric
language plpgsql
immutable
as $$
begin
  if p_customer is null or p_customer <= 0 then
    raise exception 'invalid_price';
  end if;
  if p_seller is null or p_seller <= 0 or p_seller >= p_customer then
    raise exception 'invalid_seller_price';
  end if;
  return round((p_customer - p_seller) * 100 / p_customer, 2);
end;
$$;

create or replace function public.products_apply_discount()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_cat public.categories%rowtype;
  v_old_discount numeric := case when tg_op = 'UPDATE' then old.discount_pct end;
  v_discount_changed boolean;
  v_in_range boolean;
begin
  if new.owner_type is distinct from 'merchant' then
    return new;
  end if;

  -- Old vendor panel input: a new seller price sets the discount.
  if (tg_op = 'INSERT' or new.seller_price_egp is distinct from old.seller_price_egp)
     and new.discount_pct is not distinct from v_old_discount
     and new.seller_price_egp is not null
     and new.price_egp > 0
     and new.seller_price_egp < new.price_egp then
    new.discount_pct := round((new.price_egp - new.seller_price_egp) * 100 / new.price_egp, 2);
  end if;

  if new.discount_pct is null then
    return new;
  end if;

  new.seller_price_egp := round(new.price_egp * (100 - new.discount_pct) / 100, 2);

  select * into v_cat from public.categories c where c.id = new.category_id;
  if not found then
    return new;
  end if;

  new.commission_rate := greatest(new.discount_pct - v_cat.link_customer_pct - v_cat.link_platform_pct, 0);

  v_discount_changed := tg_op = 'INSERT'
    or new.discount_pct is distinct from old.discount_pct
    or new.category_id is distinct from old.category_id
    or new.status is distinct from old.status;
  v_in_range := new.discount_pct between v_cat.discount_min_pct and v_cat.discount_max_pct;

  if new.status = 'live' and v_discount_changed and not v_in_range then
    -- A merchant moving a live product outside the limits sends it back to
    -- review; the team cannot publish it outside the limits.
    if tg_op = 'UPDATE' and old.status = 'live' and not public.is_platform_admin() then
      new.status := 'under_review';
      new.submitted_at := now();
    else
      raise exception 'discount_out_of_range'
        using hint = format('Discount must be between %s%% and %s%% in this category.',
                            v_cat.discount_min_pct, v_cat.discount_max_pct);
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists products_apply_discount on public.products;
-- Runs before products_require_shipping (alphabetical order of BEFORE triggers).
create trigger products_apply_discount
  before insert or update on public.products
  for each row execute function public.products_apply_discount();

-- Changing a category's split updates the affiliate commission of its
-- merchant products right away (for new orders only: orders keep their own).
create or replace function public.categories_apply_split()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.link_customer_pct is distinct from old.link_customer_pct
     or new.link_platform_pct is distinct from old.link_platform_pct then
    update public.products p
    set commission_rate = greatest(p.discount_pct - new.link_customer_pct - new.link_platform_pct, 0)
    where p.category_id = new.id
      and p.owner_type = 'merchant'
      and p.discount_pct is not null;
  end if;
  return null;
end;
$$;

drop trigger if exists categories_apply_split on public.categories;
create trigger categories_apply_split
  after update on public.categories
  for each row execute function public.categories_apply_split();

-- ---------------------------------------------------------------------------
-- Backfill: today's merchant products get their discount from the two prices.
-- With every share at 0, commission_rate does not change. The discount rules
-- are off during the backfill so no live product is moved back to review.
-- ---------------------------------------------------------------------------
alter table public.products disable trigger products_apply_discount;

update public.products
set discount_pct = round((price_egp - seller_price_egp) * 100 / price_egp, 2)
where owner_type = 'merchant'
  and discount_pct is null
  and seller_price_egp is not null
  and price_egp > 0
  and seller_price_egp < price_egp;

-- Merchant products with no seller price fall back to their commission.
update public.products
set discount_pct = commission_rate
where owner_type = 'merchant'
  and discount_pct is null
  and commission_rate > 0
  and commission_rate < 100;

alter table public.products enable trigger products_apply_discount;
