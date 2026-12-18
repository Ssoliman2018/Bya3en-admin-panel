-- Phase 3 · step 3: the merchant discount split on orders from affiliate links, and a commission per line.
--
-- For a product bought through an affiliate link (resolve_link_attribution, 7 days, last link):
--   customer pays   list × (1 − link_customer_pct)
--   merchant gets   list × (1 − discount_pct)                         (unchanged)
--   affiliate gets  list × (discount_pct − link_customer_pct − link_platform_pct)
--   Bayya3een keeps list × link_platform_pct                          (starts at 0, per category)
-- Other products keep the direct-purchase discount. The commission is recorded per order line as 'pending';
-- delivery, returns and the ledger come in the next step.

-- 1) Order lines remember the split ---------------------------------------------------------------------------
alter table public.order_items
  add column if not exists affiliate_id uuid references public.affiliates (id) on delete set null,
  add column if not exists affiliate_link_id uuid references public.affiliate_links (id) on delete set null,
  add column if not exists link_click_id uuid references public.link_clicks (id) on delete set null,
  add column if not exists link_customer_pct numeric(5, 2),
  add column if not exists link_platform_pct numeric(5, 2),
  add column if not exists affiliate_pct numeric(5, 2),
  add column if not exists commission_egp numeric(12, 2);

create index if not exists order_items_affiliate_idx on public.order_items (affiliate_id) where affiliate_id is not null;

comment on column public.order_items.affiliate_pct is 'Affiliate share of the list price (points), fixed when the order was placed.';
comment on column public.order_items.commission_egp is 'Affiliate commission for the whole line, fixed when the order was placed.';

-- 2) Commissions ----------------------------------------------------------------------------------------------
create table if not exists public.affiliate_commissions (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliates (id) on delete restrict,
  order_id uuid not null references public.orders (id) on delete cascade,
  order_item_id uuid not null unique references public.order_items (id) on delete cascade,
  link_id uuid references public.affiliate_links (id) on delete set null,
  click_id uuid references public.link_clicks (id) on delete set null,
  product_id uuid references public.products (id) on delete set null,
  qty integer not null check (qty > 0),
  unit_commission_egp numeric(12, 2) not null check (unit_commission_egp >= 0),
  affiliate_pct numeric(5, 2) not null,
  amount_egp numeric(12, 2) not null check (amount_egp >= 0),
  returned_qty integer not null default 0 check (returned_qty >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'available', 'paid', 'cancelled', 'reversed')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  available_at timestamptz,
  closed_at timestamptz,
  note text
);

create index if not exists affiliate_commissions_affiliate_idx on public.affiliate_commissions (affiliate_id, created_at desc);
create index if not exists affiliate_commissions_order_idx on public.affiliate_commissions (order_id);

comment on table public.affiliate_commissions is
  'One commission per order line from an affiliate link. pending → confirmed (delivered) → available (after returns window + hold) → paid; or cancelled / reversed.';

alter table public.affiliate_commissions enable row level security;
revoke all on public.affiliate_commissions from anon, authenticated;
grant select on public.affiliate_commissions to authenticated;

drop policy if exists affiliate_commissions_read on public.affiliate_commissions;
create policy affiliate_commissions_read on public.affiliate_commissions
  for select to authenticated
  using (affiliate_id = public.current_affiliate_id() or public.is_platform_admin());

-- 3) Quote and order with links -------------------------------------------------------------------------------
drop function if exists public.quote_cart(jsonb, text);
drop function if exists public.place_order(jsonb, uuid, text, numeric, uuid, text);

CREATE OR REPLACE FUNCTION public.quote_cart(p_items jsonb, p_governorate text, p_clicks jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_settings public.platform_settings;
  v_gov public.governorates;
  v_lines jsonb := '[]'::jsonb;
  v_item jsonb;
  v_product record;
  v_qty integer;
  v_color integer;
  v_size integer;
  v_delta numeric(12, 2);
  v_list numeric(12, 2);
  v_unit numeric(12, 2);
  v_label text;
  v_key text;
  v_line_weight numeric;
  v_weight numeric := 0;
  v_subtotal numeric(12, 2) := 0;
  v_list_total numeric(12, 2) := 0;
  v_bulky boolean := false;
  v_keys text[] := '{}';
  v_taken jsonb := '{}'::jsonb;
  v_shipping numeric(12, 2);
  v_service numeric(12, 2);
  -- Lines that came from an affiliate link (product id -> winning click), see resolve_link_attribution.
  v_attr jsonb := '{}'::jsonb;
  v_via_link boolean;
  v_aff_pct numeric;
  v_commission numeric(12, 2);
  v_commission_total numeric(12, 2) := 0;
  v_link_lines integer := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_cart' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'cart_too_big' using errcode = 'P0001';
  end if;

  select * into v_settings from public.platform_settings where id = 'default';

  select * into v_gov from public.governorates where id = p_governorate;
  if not found or not v_gov.is_open or v_gov.shipping_base_egp is null then
    raise exception 'governorate_unavailable' using errcode = 'P0001';
  end if;

  begin
    select coalesce(jsonb_object_agg(r.product_id::text, r.click_id), '{}'::jsonb) into v_attr
      from public.resolve_link_attribution(p_items, p_clicks, auth.uid()) r;
  exception when invalid_text_representation then
    raise exception 'product_unavailable' using errcode = 'P0001';
  end;

  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_qty := (v_item ->> 'qty')::integer;
      v_color := (v_item ->> 'color_index')::integer;
      v_size := (v_item ->> 'size_index')::integer;
    exception when others then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end;
    if v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end if;

    begin
      select p.id, p.name_ar, p.owner_type, p.merchant_id, p.price_egp, p.stock,
             p.weight_kg, p.length_cm, p.width_cm, p.height_cm, p.shipping_type,
             p.colors, p.sizes, p.default_size_index,
             coalesce(c.direct_customer_pct, 0) as direct_pct,
             coalesce(c.link_customer_pct, 0) as link_pct,
             coalesce(c.link_platform_pct, 0) as platform_pct,
             p.discount_pct
        into v_product
        from public.products p
        left join public.categories c on c.id = p.category_id
       where p.id = (v_item ->> 'product_id')::uuid
         and p.status = 'live'
         and not p.is_hidden;
    exception when invalid_text_representation then
      raise exception 'product_unavailable' using errcode = 'P0001';
    end;

    if not found then
      raise exception 'product_unavailable' using errcode = 'P0001',
        detail = coalesce(v_item ->> 'product_id', '');
    end if;

    -- Options: fill the defaults, refuse what the product does not have.
    if jsonb_array_length(v_product.colors) = 0 then
      v_color := null;
    else
      v_color := coalesce(v_color, 0);
      if v_color < 0 or v_color >= jsonb_array_length(v_product.colors) then
        raise exception 'invalid_option' using errcode = 'P0001', detail = v_product.id::text;
      end if;
    end if;
    if jsonb_array_length(v_product.sizes) = 0 then
      v_size := null;
    else
      v_size := coalesce(v_size, v_product.default_size_index, 0);
      if v_size < 0 or v_size >= jsonb_array_length(v_product.sizes) then
        raise exception 'invalid_option' using errcode = 'P0001', detail = v_product.id::text;
      end if;
    end if;

    v_key := v_product.id::text || ':' || coalesce(v_color::text, '-') || ':' || coalesce(v_size::text, '-');
    if v_key = any (v_keys) then
      raise exception 'duplicate_item' using errcode = 'P0001', detail = v_product.id::text;
    end if;
    v_keys := v_keys || v_key;

    -- Stock is per product: add up every line of it.
    v_taken := jsonb_set(
      v_taken, array[v_product.id::text],
      to_jsonb(coalesce((v_taken ->> v_product.id::text)::integer, 0) + v_qty)
    );
    if v_product.stock < (v_taken ->> v_product.id::text)::integer then
      raise exception 'out_of_stock' using errcode = 'P0001', detail = v_product.id::text;
    end if;

    if v_product.weight_kg is null or v_product.length_cm is null or v_product.width_cm is null
       or v_product.height_cm is null or v_product.shipping_type is null then
      raise exception 'missing_shipping_data' using errcode = 'P0001', detail = v_product.id::text;
    end if;

    v_delta := coalesce((v_product.sizes -> v_size ->> 'price_delta')::numeric, 0);
    v_list := v_product.price_egp + v_delta;
    -- From a link: the customer gets the link share of the merchant discount, the affiliate gets what is left
    -- after the customer's and Bayya3een's shares. Otherwise the direct-purchase discount.
    v_via_link := v_attr ? v_product.id::text and v_product.owner_type = 'merchant'
                  and v_product.discount_pct is not null;
    v_aff_pct := case when v_via_link
      then greatest(0, v_product.discount_pct - v_product.link_pct - v_product.platform_pct) else 0 end;
    v_unit := case
      when v_via_link then round(v_list * (1 - v_product.link_pct / 100), 2)
      when v_product.owner_type = 'merchant'
        then round(v_list * (1 - v_product.direct_pct / 100), 2)
      else v_list
    end;
    v_commission := round(v_list * v_aff_pct / 100, 2) * v_qty;
    if v_via_link then
      v_link_lines := v_link_lines + 1;
      v_commission_total := v_commission_total + v_commission;
    end if;
    v_label := nullif(concat_ws(' · ',
      v_product.colors -> v_color ->> 'name_ar',
      v_product.sizes -> v_size ->> 'label'
    ), '');

    v_line_weight := greatest(
      v_product.weight_kg,
      v_product.length_cm * v_product.width_cm * v_product.height_cm / v_settings.volumetric_divisor
    ) * v_qty;

    v_weight := v_weight + v_line_weight;
    v_subtotal := v_subtotal + v_unit * v_qty;
    v_list_total := v_list_total + v_list * v_qty;
    v_bulky := v_bulky or v_product.shipping_type = 'bulky';

    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id,
      'name_ar', v_product.name_ar,
      'merchant_id', v_product.merchant_id,
      'color_index', v_color,
      'size_index', v_size,
      'options_ar', v_label,
      'qty', v_qty,
      'list_price_egp', v_list,
      'unit_price_egp', v_unit,
      'line_total_egp', v_unit * v_qty,
      'charged_weight_kg', round(v_line_weight, 3),
      'via_link', v_via_link,
      'link_customer_pct', case when v_via_link then v_product.link_pct end,
      'link_platform_pct', case when v_via_link then v_product.platform_pct end,
      'affiliate_pct', case when v_via_link then v_aff_pct end,
      'commission_egp', case when v_via_link then v_commission end
    );
  end loop;

  v_shipping := v_gov.shipping_base_egp
    + ceil(greatest(v_weight - 1, 0)) * coalesce(v_gov.shipping_extra_kg_egp, 0)
    + case when v_bulky then coalesce(v_gov.bulky_surcharge_egp, 0) else 0 end;

  v_service := round(v_subtotal * v_settings.service_fee_pct / 100, 2);

  return jsonb_build_object(
    'lines', v_lines,
    'governorate_id', v_gov.id,
    'governorate_ar', v_gov.name_ar,
    'delivery_days_min', v_gov.delivery_days_min,
    'delivery_days_max', v_gov.delivery_days_max,
    'charged_weight_kg', round(v_weight, 3),
    'has_bulky', v_bulky,
    'list_total_egp', v_list_total,
    'discount_egp', v_list_total - v_subtotal,
    'subtotal_egp', v_subtotal,
    'shipping_egp', v_shipping,
    'service_fee_pct', v_settings.service_fee_pct,
    'service_fee_egp', v_service,
    'total_egp', v_subtotal + v_shipping + v_service,
    'link_lines', v_link_lines
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.place_order(p_items jsonb, p_address_id uuid, p_payment_method text, p_expected_total numeric, p_request_id uuid, p_notes text DEFAULT NULL::text, p_clicks jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_customer public.customers;
  v_address public.addresses;
  v_settings public.platform_settings;
  v_existing public.orders;
  v_ids uuid[];
  v_quote jsonb;
  v_line jsonb;
  v_order public.orders;
  v_pay_to text;
  v_item public.order_items;
  v_attr record;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'P0001';
  end if;

  select * into v_customer from public.customers where id = v_uid;
  if not found then
    raise exception 'profile_required' using errcode = 'P0001';
  end if;

  if p_request_id is null then
    raise exception 'request_id_required' using errcode = 'P0001';
  end if;

  select * into v_existing from public.orders
   where customer_id = v_uid and request_id = p_request_id;
  if found then
    return jsonb_build_object(
      'order_id', v_existing.id, 'code', v_existing.code,
      'total_egp', v_existing.total_egp, 'payment_method', v_existing.payment_method,
      'payment_due_at', v_existing.payment_due_at, 'repeated', true
    );
  end if;

  select * into v_settings from public.platform_settings where id = 'default';

  v_pay_to := case p_payment_method
    when 'instapay' then v_settings.instapay_address
    when 'wallet' then v_settings.wallet_number
  end;
  if v_pay_to is null then
    raise exception 'payment_method_unavailable' using errcode = 'P0001';
  end if;

  select * into v_address from public.addresses
   where id = p_address_id and customer_id = v_uid;
  if not found then
    raise exception 'address_not_found' using errcode = 'P0001';
  end if;

  if p_notes is not null and length(p_notes) > 500 then
    raise exception 'notes_too_long' using errcode = 'P0001';
  end if;

  perform 1 from public.customers where id = v_uid for update;

  if (select count(*) from public.orders
       where customer_id = v_uid and payment_status = 'awaiting') >= v_settings.max_unpaid_orders then
    raise exception 'too_many_unpaid' using errcode = 'P0001';
  end if;

  begin
    select array_agg(distinct (e ->> 'product_id')::uuid order by (e ->> 'product_id')::uuid)
      into v_ids
      from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]' end) e;
  exception when invalid_text_representation then
    raise exception 'product_unavailable' using errcode = 'P0001';
  end;
  perform 1 from public.products where id = any (coalesce(v_ids, '{}')) order by id for update;

  v_quote := public.quote_cart(p_items, v_address.governorate_id, p_clicks);

  if p_expected_total is null or (v_quote ->> 'total_egp')::numeric <> p_expected_total then
    raise exception 'price_changed' using errcode = 'P0001', detail = v_quote::text;
  end if;

  insert into public.orders (
    code, customer_id, request_id, customer_name, governorate, governorate_id,
    shipping_address, payment_method, status, payment_status, payment_due_at,
    list_total_egp, discount_egp, subtotal_egp, shipping_fee_egp,
    service_fee_pct, service_fee_egp, total_egp, charged_weight_kg,
    delivery_days_min, delivery_days_max, notes
  ) values (
    'BY-' || nextval('public.order_code_seq'), v_uid, p_request_id,
    v_customer.full_name, v_quote ->> 'governorate_ar', v_address.governorate_id,
    jsonb_build_object(
      'recipient_name', v_address.recipient_name, 'phone', v_address.phone,
      'governorate_id', v_address.governorate_id, 'governorate_ar', v_quote ->> 'governorate_ar',
      'area', v_address.area, 'street', v_address.street, 'building', v_address.building,
      'floor', v_address.floor, 'apartment', v_address.apartment, 'landmark', v_address.landmark
    ),
    p_payment_method::public.payment_method, 'new', 'awaiting',
    now() + make_interval(hours => v_settings.payment_hold_hours),
    (v_quote ->> 'list_total_egp')::numeric, (v_quote ->> 'discount_egp')::numeric,
    (v_quote ->> 'subtotal_egp')::numeric, (v_quote ->> 'shipping_egp')::numeric,
    (v_quote ->> 'service_fee_pct')::numeric, (v_quote ->> 'service_fee_egp')::numeric,
    (v_quote ->> 'total_egp')::numeric, (v_quote ->> 'charged_weight_kg')::numeric,
    (v_quote ->> 'delivery_days_min')::integer, (v_quote ->> 'delivery_days_max')::integer,
    nullif(btrim(p_notes), '')
  )
  returning * into v_order;

  for v_line in select * from jsonb_array_elements(v_quote -> 'lines') loop
    insert into public.order_items (
      order_id, product_id, merchant_id, product_name_ar, qty,
      list_price_egp, unit_price_egp, line_total_egp, seller_price_egp,
      category_id, owner_type, charged_weight_kg,
      color_index, size_index, options_ar,
      link_customer_pct, link_platform_pct, affiliate_pct, commission_egp
    )
    select v_order.id, p.id, p.merchant_id, p.name_ar, (v_line ->> 'qty')::integer,
           (v_line ->> 'list_price_egp')::numeric, (v_line ->> 'unit_price_egp')::numeric,
           (v_line ->> 'line_total_egp')::numeric,
           case
             when p.owner_type <> 'merchant' then null
             when p.discount_pct is not null
               then round((v_line ->> 'list_price_egp')::numeric * (100 - p.discount_pct) / 100, 2)
             else p.seller_price_egp
                  + coalesce((p.sizes -> ((v_line ->> 'size_index')::integer) ->> 'price_delta')::numeric, 0)
           end,
           p.category_id, p.owner_type::text, (v_line ->> 'charged_weight_kg')::numeric,
           (v_line ->> 'color_index')::integer, (v_line ->> 'size_index')::integer,
           v_line ->> 'options_ar',
           (v_line ->> 'link_customer_pct')::numeric, (v_line ->> 'link_platform_pct')::numeric,
           (v_line ->> 'affiliate_pct')::numeric, (v_line ->> 'commission_egp')::numeric
      from public.products p
     where p.id = (v_line ->> 'product_id')::uuid
    returning * into v_item;

    -- A line from an affiliate link: who brought it, and the commission (pending until delivery).
    if (v_line ->> 'via_link')::boolean then
      select r.* into v_attr
        from public.resolve_link_attribution(p_items, p_clicks, v_uid) r
       where r.product_id = v_item.product_id;
      if v_attr.click_id is null then
        raise exception 'price_changed' using errcode = 'P0001';
      end if;
      update public.order_items oi
         set affiliate_id = v_attr.affiliate_id, affiliate_link_id = v_attr.link_id, link_click_id = v_attr.click_id
       where oi.id = v_item.id;
      insert into public.affiliate_commissions (
        affiliate_id, order_id, order_item_id, link_id, click_id, product_id, qty, unit_commission_egp,
        affiliate_pct, amount_egp, status
      ) values (
        v_attr.affiliate_id, v_order.id, v_item.id, v_attr.link_id, v_attr.click_id, v_item.product_id, v_item.qty,
        round(v_item.list_price_egp * v_item.affiliate_pct / 100, 2), v_item.affiliate_pct,
        v_item.commission_egp, 'pending'
      );
    end if;

    update public.products
       set stock = stock - (v_line ->> 'qty')::integer
     where id = (v_line ->> 'product_id')::uuid;
  end loop;

  update public.orders o
     set affiliate_code = (select string_agg(distinct a.code, ',' order by a.code)
                             from public.order_items oi join public.affiliates a on a.id = oi.affiliate_id
                            where oi.order_id = v_order.id)
   where o.id = v_order.id;

  return jsonb_build_object(
    'order_id', v_order.id, 'code', v_order.code,
    'total_egp', v_order.total_egp, 'payment_method', v_order.payment_method,
    'pay_to', v_pay_to, 'payment_due_at', v_order.payment_due_at,
    'quote', v_quote, 'repeated', false
  );
end;
$function$;


revoke all on function public.quote_cart(jsonb, text, jsonb) from public;
grant execute on function public.quote_cart(jsonb, text, jsonb) to anon, authenticated;
revoke all on function public.place_order(jsonb, uuid, text, numeric, uuid, text, jsonb) from public, anon;
grant execute on function public.place_order(jsonb, uuid, text, numeric, uuid, text, jsonb) to authenticated;
