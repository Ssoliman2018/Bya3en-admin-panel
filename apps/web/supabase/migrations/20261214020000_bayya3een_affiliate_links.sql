-- Phase 3 · step 2: affiliate links, clicks and order attribution.
--
-- * A link is one affiliate + one product + one channel, with a short code (bayya3een.app/l/<code>).
-- * Opening a link records a click (signed in or not). Repeat opens from the same visitor within 30 minutes
--   are kept but marked duplicate, and the affiliate opening their own link is marked self: neither counts.
-- * Attribution is per product: for each order line, the latest click on a link to that product within the
--   attribution window (commission_settings.attr_days, 7 days) wins. The affiliate's own purchase is never
--   attributed. Orders use it from the next step (discount split and commission).

-- 1) What the affiliate earns on a product ------------------------------------------------------------------
-- Points of the price: merchant discount − customer's link share − Bayya3een's link share (per category).
create or replace function public.affiliate_share_pct(p_product uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p.discount_pct is null then null
    else greatest(0, p.discount_pct - coalesce(c.link_customer_pct, 0) - coalesce(c.link_platform_pct, 0))
  end
    from public.products p
    left join public.categories c on c.id = p.category_id
   where p.id = p_product;
$$;

grant execute on function public.affiliate_share_pct(uuid) to anon, authenticated;

-- A product can be promoted when it is live, merchant-owned and leaves the affiliate a share.
create or replace function public.product_promotable(p_product uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.products p
      join public.merchants m on m.id = p.merchant_id
     where p.id = p_product and p.status = 'live' and not p.is_hidden and not coalesce(p.is_paused, false)
       and p.owner_type = 'merchant' and m.status = 'active'
       and coalesce(public.affiliate_share_pct(p.id), 0) > 0
  );
$$;

grant execute on function public.product_promotable(uuid) to anon, authenticated;

-- 2) Links -------------------------------------------------------------------------------------------------------
create table if not exists public.affiliate_links (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9]{7}$'),
  affiliate_id uuid not null references public.affiliates (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  channel text not null default 'copy' check (channel in ('whatsapp', 'facebook', 'instagram', 'telegram', 'tiktok', 'copy')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (affiliate_id, product_id, channel)
);

create index if not exists affiliate_links_affiliate_idx on public.affiliate_links (affiliate_id, created_at desc);
create index if not exists affiliate_links_product_idx on public.affiliate_links (product_id);

comment on table public.affiliate_links is 'One affiliate link: affiliate + product + channel. Created only by create_affiliate_link.';

alter table public.affiliate_links enable row level security;
revoke all on public.affiliate_links from anon, authenticated;
grant select on public.affiliate_links to authenticated;

drop policy if exists affiliate_links_read on public.affiliate_links;
create policy affiliate_links_read on public.affiliate_links
  for select to authenticated
  using (affiliate_id = public.current_affiliate_id() or public.is_platform_admin());

-- 3) Clicks ------------------------------------------------------------------------------------------------------
create table if not exists public.link_clicks (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.affiliate_links (id) on delete cascade,
  clicked_at timestamptz not null default now(),
  -- Hash of the browser/app visitor id, and of the network address and browser (for fraud checks later).
  visitor_hash text not null,
  ip_hash text,
  ua_hash text,
  customer_id uuid references auth.users (id) on delete set null,
  is_duplicate boolean not null default false,
  is_self boolean not null default false
);

create index if not exists link_clicks_link_idx on public.link_clicks (link_id, clicked_at desc);
create index if not exists link_clicks_visitor_idx on public.link_clicks (visitor_hash, clicked_at desc);
create index if not exists link_clicks_customer_idx on public.link_clicks (customer_id, clicked_at desc) where customer_id is not null;

comment on table public.link_clicks is 'Link opens. Duplicate (same visitor within 30 minutes) and self opens are kept but not counted.';

alter table public.link_clicks enable row level security;
revoke all on public.link_clicks from anon, authenticated;
grant select on public.link_clicks to authenticated;

drop policy if exists link_clicks_admin_read on public.link_clicks;
create policy link_clicks_admin_read on public.link_clicks
  for select to authenticated using (public.is_platform_admin());

-- 4) Creating a link ---------------------------------------------------------------------------------------------
create or replace function public.create_affiliate_link(p_product uuid, p_channel text default 'copy')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_aff public.affiliates%rowtype;
  v_link public.affiliate_links%rowtype;
  v_channel text := coalesce(nullif(btrim(p_channel), ''), 'copy');
  v_code text;
begin
  select * into v_aff from public.affiliates a where a.id = public.require_affiliate_id();
  if v_aff.status <> 'active' then
    raise exception 'affiliate_not_active' using errcode = '22023';
  end if;
  if v_channel not in ('whatsapp', 'facebook', 'instagram', 'telegram', 'tiktok', 'copy') then
    raise exception 'invalid_channel' using errcode = '22023';
  end if;
  if not public.product_promotable(p_product) then
    raise exception 'product_not_promotable' using errcode = '22023';
  end if;

  select * into v_link from public.affiliate_links l
   where l.affiliate_id = v_aff.id and l.product_id = p_product and l.channel = v_channel;
  if not found then
    loop
      v_code := lower(substr(translate(encode(extensions.gen_random_bytes(8), 'base64'), '+/=', ''), 1, 7));
      exit when v_code ~ '^[a-z0-9]{7}$' and not exists (select 1 from public.affiliate_links l where l.code = v_code);
    end loop;
    insert into public.affiliate_links (code, affiliate_id, product_id, channel)
    values (v_code, v_aff.id, p_product, v_channel)
    returning * into v_link;
  elsif not v_link.is_active then
    update public.affiliate_links l set is_active = true where l.id = v_link.id returning * into v_link;
  end if;

  return jsonb_build_object(
    'id', v_link.id,
    'code', v_link.code,
    'path', '/l/' || v_link.code,
    'productId', v_link.product_id,
    'channel', v_link.channel,
    'sharePct', public.affiliate_share_pct(v_link.product_id),
    'createdAt', v_link.created_at
  );
end;
$$;

revoke all on function public.create_affiliate_link(uuid, text) from public, anon;
grant execute on function public.create_affiliate_link(uuid, text) to authenticated;

-- 5) Opening a link ----------------------------------------------------------------------------------------------
-- Called by the web page and the app when a link is opened. p_visitor is a random id the browser or app keeps.
-- Returns where to go and, when the link is valid, the click to send with the order.
create or replace function public.record_link_click(p_code text, p_visitor text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.affiliate_links%rowtype;
  v_aff public.affiliates%rowtype;
  v_visitor text := btrim(coalesce(p_visitor, ''));
  v_hash text;
  v_headers jsonb;
  v_ip text;
  v_ua text;
  v_prev public.link_clicks%rowtype;
  v_click uuid;
  v_dup boolean := false;
  v_self boolean := false;
  v_days int;
  v_valid boolean;
  v_slug text;
begin
  if char_length(v_visitor) < 8 or char_length(v_visitor) > 100 then
    raise exception 'invalid_visitor' using errcode = '22023';
  end if;
  select * into v_link from public.affiliate_links l where l.code = lower(btrim(coalesce(p_code, '')));
  if not found then
    raise exception 'link_not_found' using errcode = '22023';
  end if;
  select * into v_aff from public.affiliates a where a.id = v_link.affiliate_id;
  select p.slug into v_slug from public.products p where p.id = v_link.product_id;
  v_valid := v_link.is_active and v_aff.status = 'active' and public.product_promotable(v_link.product_id);

  if not v_valid then
    -- Still show the product, without the link discount, and record nothing.
    return jsonb_build_object('valid', false, 'productId', v_link.product_id, 'slug', v_slug);
  end if;

  v_hash := md5('bayya3een-visitor:' || v_visitor);
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    v_headers := null;
  end;
  v_ip := split_part(coalesce(v_headers ->> 'x-forwarded-for', v_headers ->> 'x-real-ip', ''), ',', 1);
  v_ua := v_headers ->> 'user-agent';
  v_self := auth.uid() is not null and auth.uid() = v_aff.auth_user_id;

  select * into v_prev from public.link_clicks c
   where c.link_id = v_link.id and c.visitor_hash = v_hash
   order by c.clicked_at desc limit 1;

  if v_prev.id is not null and v_prev.clicked_at > now() - interval '1 minute'
     and v_prev.customer_id is not distinct from auth.uid() then
    -- Reloads: reuse the click instead of adding rows.
    v_click := v_prev.id;
  else
    v_dup := v_prev.id is not null and v_prev.clicked_at > now() - interval '30 minutes';
    insert into public.link_clicks (link_id, visitor_hash, ip_hash, ua_hash, customer_id, is_duplicate, is_self)
    values (
      v_link.id, v_hash,
      case when nullif(btrim(v_ip), '') is null then null else md5('bayya3een-ip:' || btrim(v_ip)) end,
      case when v_ua is null then null else md5(v_ua) end,
      auth.uid(), v_dup, v_self
    )
    returning id into v_click;
  end if;

  select coalesce(s.attr_days, 7) into v_days from public.commission_settings s where s.id = 'default';
  return jsonb_build_object(
    'valid', true,
    'clickId', v_click,
    'productId', v_link.product_id,
    'slug', v_slug,
    'affiliateName', v_aff.name,
    'expiresAt', now() + make_interval(days => coalesce(v_days, 7))
  );
end;
$$;

revoke all on function public.record_link_click(text, text) from public;
grant execute on function public.record_link_click(text, text) to anon, authenticated;

-- 6) Attribution -------------------------------------------------------------------------------------------------
-- For each product in p_items ([{product_id, qty}]), the winning click: the latest one on a link to that
-- product, among the clicks the buyer's browser/app sent (p_clicks: [click ids]) and the clicks recorded while
-- the buyer was signed in, inside the attribution window, on an active link of an active affiliate, and not the
-- buyer's own link. Internal: used by quote_cart and place_order.
create or replace function public.resolve_link_attribution(p_items jsonb, p_clicks jsonb, p_buyer uuid)
returns table (product_id uuid, click_id uuid, link_id uuid, affiliate_id uuid, clicked_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  with settings as (
    select coalesce((select s.attr_days from public.commission_settings s where s.id = 'default'), 7) as days
  ),
  wanted as (
    select distinct (i ->> 'product_id')::uuid as product_id
      from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) i
  ),
  sent as (
    select (c #>> '{}')::uuid as id
      from jsonb_array_elements(case when jsonb_typeof(p_clicks) = 'array' then p_clicks else '[]'::jsonb end) c
     where (c #>> '{}') ~ '^[0-9a-f-]{36}$'
  ),
  candidates as (
    select c.id, c.clicked_at, l.id as link_id, l.product_id, l.affiliate_id
      from public.link_clicks c
      join public.affiliate_links l on l.id = c.link_id
      join public.affiliates a on a.id = l.affiliate_id
      cross join settings s
     where (c.id in (select id from sent) or (p_buyer is not null and c.customer_id = p_buyer))
       and c.clicked_at >= now() - make_interval(days => s.days)
       and not c.is_self
       and l.is_active
       and a.status = 'active'
       and (p_buyer is null or a.auth_user_id is distinct from p_buyer)
       and l.product_id in (select w.product_id from wanted w)
  )
  select distinct on (c.product_id) c.product_id, c.id, c.link_id, c.affiliate_id, c.clicked_at
    from candidates c
   where public.product_promotable(c.product_id)
   order by c.product_id, c.clicked_at desc;
$$;

revoke all on function public.resolve_link_attribution(jsonb, jsonb, uuid) from public, anon, authenticated;

-- 7) The affiliate's links with their numbers --------------------------------------------------------------------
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
        'price', p.price_egp,
        'sharePct', public.affiliate_share_pct(p.id),
        'clicks', (select count(*) from public.link_clicks c where c.link_id = l.id and not c.is_duplicate and not c.is_self),
        'clicks7d', (select count(*) from public.link_clicks c where c.link_id = l.id and not c.is_duplicate
                       and not c.is_self and c.clicked_at >= now() - interval '7 days'),
        'lastClickAt', (select max(c.clicked_at) from public.link_clicks c where c.link_id = l.id and not c.is_self)
      ) as x
        from public.affiliate_links l
        join public.products p on p.id = l.product_id
       where l.affiliate_id = public.require_affiliate_id()
    ) t;
$$;

revoke all on function public.my_affiliate_links() from public, anon;
grant execute on function public.my_affiliate_links() to authenticated;

-- The affiliate can switch a link off (and create_affiliate_link switches it back on).
create or replace function public.set_affiliate_link_active(p_link uuid, p_active boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.affiliate_links l set is_active = p_active
   where l.id = p_link and l.affiliate_id = public.require_affiliate_id();
  if not found then
    raise exception 'link_not_found' using errcode = '22023';
  end if;
  return p_active;
end;
$$;

revoke all on function public.set_affiliate_link_active(uuid, boolean) from public, anon;
grant execute on function public.set_affiliate_link_active(uuid, boolean) to authenticated;
