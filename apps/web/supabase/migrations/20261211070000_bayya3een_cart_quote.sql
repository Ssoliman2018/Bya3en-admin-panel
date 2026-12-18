/*
 * Bayya3een | بياعين — Server-side cart price (Phase 1, step 1)
 *
 * The app never decides a price. quote_cart() returns what the customer pays
 * for a cart sent to one governorate, from the live data:
 *
 *   - Item price: the product price. Direct purchase of a merchant product
 *     gets the category's direct_customer_pct off (the rest of the merchant's
 *     discount stays with Bayya3een). Bayya3een's own products: no discount.
 *   - Shipping: one shipment for the whole order. Charged weight is the larger
 *     of the real weight and the volume weight (L×W×H ÷ volumetric divisor),
 *     summed over the items. Fee = governorate base price for the first kg
 *     + extra price for each kg (or part) after it + the bulky surcharge once
 *     when any item is bulky.
 *   - Service fee: platform_settings.service_fee_pct of the items total.
 *
 * Money is rounded to the piaster (2 decimals). Link purchases (affiliate
 * split) come in phase 3; placing the order (prices fixed, stock held) is the
 * next step and will call this same function.
 */

alter table public.platform_settings
  add column if not exists volumetric_divisor integer not null default 5000
    check (volumetric_divisor between 1000 and 10000);

comment on column public.platform_settings.volumetric_divisor is
  'Volume weight = length × width × height (cm) ÷ this. 5000 is the usual courier value.';

create or replace function public.quote_cart(p_items jsonb, p_governorate text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_settings public.platform_settings;
  v_gov public.governorates;
  v_lines jsonb := '[]'::jsonb;
  v_item jsonb;
  v_product record;
  v_qty integer;
  v_unit numeric(12, 2);
  v_line_weight numeric;
  v_weight numeric := 0;
  v_subtotal numeric(12, 2) := 0;
  v_list_total numeric(12, 2) := 0;
  v_bulky boolean := false;
  v_seen uuid[] := '{}';
  v_shipping numeric(12, 2);
  v_service numeric(12, 2);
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

  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_qty := (v_item ->> 'qty')::integer;
    exception when others then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end;
    if v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end if;

    select p.id, p.name_ar, p.owner_type, p.merchant_id, p.price_egp, p.stock,
           p.weight_kg, p.length_cm, p.width_cm, p.height_cm, p.shipping_type,
           coalesce(c.direct_customer_pct, 0) as direct_pct
      into v_product
      from public.products p
      left join public.categories c on c.id = p.category_id
     where p.id = (v_item ->> 'product_id')::uuid
       and p.status = 'live'
       and not p.is_hidden;

    if not found then
      raise exception 'product_unavailable' using errcode = 'P0001',
        detail = coalesce(v_item ->> 'product_id', '');
    end if;
    if v_product.id = any (v_seen) then
      raise exception 'duplicate_item' using errcode = 'P0001', detail = v_product.id::text;
    end if;
    v_seen := v_seen || v_product.id;

    if v_product.stock < v_qty then
      raise exception 'out_of_stock' using errcode = 'P0001', detail = v_product.id::text;
    end if;
    if v_product.weight_kg is null or v_product.length_cm is null or v_product.width_cm is null
       or v_product.height_cm is null or v_product.shipping_type is null then
      raise exception 'missing_shipping_data' using errcode = 'P0001', detail = v_product.id::text;
    end if;

    v_unit := case
      when v_product.owner_type = 'merchant'
        then round(v_product.price_egp * (1 - v_product.direct_pct / 100), 2)
      else v_product.price_egp
    end;

    v_line_weight := greatest(
      v_product.weight_kg,
      v_product.length_cm * v_product.width_cm * v_product.height_cm / v_settings.volumetric_divisor
    ) * v_qty;

    v_weight := v_weight + v_line_weight;
    v_subtotal := v_subtotal + v_unit * v_qty;
    v_list_total := v_list_total + v_product.price_egp * v_qty;
    v_bulky := v_bulky or v_product.shipping_type = 'bulky';

    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id,
      'name_ar', v_product.name_ar,
      'merchant_id', v_product.merchant_id,
      'qty', v_qty,
      'list_price_egp', v_product.price_egp,
      'unit_price_egp', v_unit,
      'line_total_egp', v_unit * v_qty,
      'charged_weight_kg', round(v_line_weight, 3)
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
    'total_egp', v_subtotal + v_shipping + v_service
  );
end;
$$;

comment on function public.quote_cart(jsonb, text) is
  'Price of a cart for one governorate: items, direct discount, one shipping fee, service fee. Items: [{product_id, qty}].';

revoke all on function public.quote_cart(jsonb, text) from public;
grant execute on function public.quote_cart(jsonb, text) to anon, authenticated;
