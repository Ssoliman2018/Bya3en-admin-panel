-- Bayya3een · phase 2: merchant orders from the real order flow.
-- The merchant sees an order only after Bayya3een confirms the payment. The merchant's one action is
-- "packed, ready for the courier" (item confirmed → processing). When every open item of the order is packed,
-- the order moves to processing by itself. Payment confirmation and shipping (waybill) stay with the team.

create or replace function public.merchant_set_item_status(p_merchant uuid, p_item uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.order_items%rowtype;
  v_order public.orders%rowtype;
begin
  p_merchant := public.require_merchant_id();
  if not exists (select 1 from public.merchants m where m.id = p_merchant and m.status = 'active') then
    raise exception 'invalid_merchant' using errcode = '42501';
  end if;
  select * into v_item from public.order_items oi where oi.id = p_item and oi.merchant_id = p_merchant for update;
  if not found then
    raise exception 'invalid_item' using errcode = '22023';
  end if;
  select * into v_order from public.orders o where o.id = v_item.order_id for update;
  if v_order.payment_status <> 'paid' then
    raise exception 'not_paid' using errcode = '22023';
  end if;
  if p_status <> 'processing' or v_item.status <> 'confirmed' or v_order.status not in ('confirmed', 'processing') then
    raise exception 'invalid_transition' using errcode = '22023';
  end if;

  update public.order_items oi set status = 'processing', updated_at = now() where oi.id = p_item;

  if v_order.status = 'confirmed' and not exists (
    select 1 from public.order_items oi
    where oi.order_id = v_order.id and oi.status not in ('processing', 'cancelled', 'returned', 'refunded')
  ) then
    perform set_config('bayya3een.order_note', 'كل المنتجات اتجهّزت من التجار', true);
    update public.orders o set status = 'processing', processing_at = now(), updated_at = now()
    where o.id = v_order.id;
    perform set_config('bayya3een.order_note', '', true);
  end if;
end;
$$;

revoke all on function public.merchant_set_item_status(uuid, uuid, text) from public, anon;
grant execute on function public.merchant_set_item_status(uuid, uuid, text) to authenticated;

create or replace function public.merchant_dashboard(p_merchant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_m public.merchants%rowtype;
  v_reason text;
begin
  p_merchant := public.require_merchant_id();
  select * into v_m from public.merchants m where m.id = p_merchant;
  if not found then
    raise exception 'invalid_merchant';
  end if;
  v_reason := public.merchant_hidden_reason(p_merchant);

  return jsonb_build_object(
    'today', current_date,
    'merchant', jsonb_build_object(
      'id', v_m.id,
      'store', v_m.store_name,
      'legal', v_m.legal_name,
      'contact', v_m.contact_name,
      'kind', v_m.business_kind,
      'cr', v_m.cr_number,
      'city', coalesce(nullif(concat_ws('، ', v_m.area, v_m.governorate), ''), v_m.city),
      'category', v_m.category_id,
      'fee', v_m.marketplace_fee_pct,
      'status', v_m.status,
      'rejection', v_m.rejection_reason
    ),
    'policy', (
      select jsonb_build_object('expiry', p.merchant_expiry, 'grace', p.merchant_grace, 'reminders', p.reminders)
      from public.subscription_policy p where p.id = 'default'
    ),
    'subscription', (
      select jsonb_build_object(
        'id', s.id, 'code', s.code, 'packageId', s.package_id, 'name', s.package_name, 'price', s.price_egp,
        'days', s.days, 'limit', s.product_limit, 'features', to_jsonb(s.features), 'status', s.status,
        'autoRenew', s.auto_renew, 'startsAt', s.starts_at, 'endsAt', s.ends_at,
        'scheduled', s.scheduled_package_id,
        'legacy', coalesce(pk.is_active and pk.price_egp <> s.price_egp, false),
        'history', s.history
      )
      from public.subscriptions s
      left join public.subscription_packages pk on pk.id = s.package_id
      where s.party_type = 'merchant' and s.owner_code = p_merchant::text
      order by s.ends_at desc limit 1
    ),
    'packages', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', pk.id, 'name', pk.name_en, 'ar', pk.name_ar, 'price', pk.price_egp, 'days', pk.days,
          'limit', pk.product_limit, 'fair', pk.fair_use_limit, 'features', to_jsonb(pk.features))
        order by pk.price_egp)
      from public.subscription_packages pk
      where pk.party_type = 'merchant' and pk.is_active
    ), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name_ar,
          'minDiscount', c.discount_min_pct, 'maxDiscount', c.discount_max_pct) order by c.sort_order, c.id)
      from public.categories c where c.is_active
    ), '[]'::jsonb),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', p.id, 'name', p.name_ar, 'category', p.category_id, 'categoryName', c.name_ar,
          'price', p.price_egp, 'sellerPrice', p.seller_price_egp, 'old', p.compare_at_price_egp,
          'stock', p.stock, 'rate', p.commission_rate, 'discount', p.discount_pct,
          'status', p.status, 'paused', p.is_paused, 'code', p.submission_code, 'submittedAt', p.submitted_at,
          'note', p.rejection_reason,
          'photo', (select pm.url from public.product_media pm where pm.product_id = p.id
                    order by pm.sort_order limit 1),
          'hiddenReason', case
            when p.status not in ('live', 'hidden') then null
            when v_reason is not null then v_reason
            when p.status = 'hidden' or p.is_hidden then 'مخفي من بياعين'
            when p.is_paused then 'التاجر وقفه مؤقتاً'
          end)
        order by p.created_at desc)
      from public.products p
      left join public.categories c on c.id = p.category_id
      where p.merchant_id = p_merchant
    ), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', oi.id, 'order', o.code, 'date', o.created_at, 'productId', oi.product_id,
          'name', oi.product_name_ar, 'options', oi.options_ar, 'qty', oi.qty, 'price', oi.unit_price_egp,
          'sellerPrice', coalesce(oi.seller_price_egp, oi.unit_price_egp),
          'returnedQty', public.order_item_returned_qty(oi.id),
          'status', oi.status, 'orderStatus', o.status,
          'paidAt', o.payment_confirmed_at, 'shippedAt', o.shipped_at, 'deliveredAt', o.delivered_at,
          'courier', o.courier_name, 'tracking', o.tracking_number,
          'customer', btrim(split_part(o.customer_name, ' ', 1) || ' '
            || coalesce(nullif(left(split_part(o.customer_name, ' ', 2), 1), '') || '.', '')),
          'gov', o.governorate,
          'others', (select count(distinct coalesce(x.merchant_id::text, 'bayya3een'))
                     from public.order_items x
                     where x.order_id = o.id and x.merchant_id is distinct from p_merchant))
        order by o.created_at desc, oi.created_at)
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.merchant_id = p_merchant
        -- The merchant only sees an order once Bayya3een has confirmed the customer's payment.
        and (o.payment_status = 'paid' or o.payment_confirmed_at is not null)
    ), '[]'::jsonb),
    'settlements', coalesce((
      select jsonb_agg(jsonb_build_object(
          'code', st.code, 'period', st.period_label, 'gross', st.gross_egp, 'fee', st.fee_egp,
          'refund', st.refund_egp, 'net', st.net_egp, 'status', st.status, 'settledAt', st.settled_at)
        order by st.created_at desc, st.code)
      from public.merchant_settlements st where st.merchant_id = p_merchant
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
          'invoice', sp.invoice_code, 'pkg', sp.package_name, 'kind', sp.kind, 'amount', sp.amount_egp,
          'method', sp.method, 'status', sp.status, 'date', sp.paid_at)
        order by sp.paid_at desc, sp.created_at desc)
      from public.subscription_payments sp
      where sp.party_type = 'merchant' and sp.owner_code = p_merchant::text
    ), '[]'::jsonb)
  );
end;
$function$;
