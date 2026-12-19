-- Phase 3 · step 6: what the web store (apps/store) needs from the database.
--
-- * link_target: where a link goes, without recording a click. Used for link previews (WhatsApp, Facebook…),
--   whose robots open the link before anyone taps it.
-- * product_offer: the price the visitor will pay for a product: the link price when one of their clicks
--   (sent by the browser, or recorded while signed in) wins the product, otherwise the direct price.
--   Same rules as quote_cart, so the page and the checkout agree.

create or replace function public.link_target(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('slug', p.slug, 'productId', p.id)
    from public.affiliate_links l
    join public.products p on p.id = l.product_id
   where l.code = lower(btrim(coalesce(p_code, '')))
     and p.status = 'live' and not p.is_hidden;
$$;

revoke all on function public.link_target(text) from public;
grant execute on function public.link_target(text) to anon, authenticated;

create or replace function public.product_offer(p_product uuid, p_clicks jsonb default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_p record;
  v_link boolean := false;
begin
  select p.id, p.price_egp, p.owner_type, p.discount_pct,
         coalesce(c.direct_customer_pct, 0) as direct_pct,
         coalesce(c.link_customer_pct, 0) as link_pct
    into v_p
    from public.products p
    left join public.categories c on c.id = p.category_id
   where p.id = p_product and p.status = 'live' and not p.is_hidden;
  if not found then
    return null;
  end if;

  if v_p.owner_type = 'merchant' and v_p.discount_pct is not null then
    v_link := exists (
      select 1 from public.resolve_link_attribution(
        jsonb_build_array(jsonb_build_object('product_id', p_product, 'qty', 1)), p_clicks, auth.uid())
    );
  end if;

  return jsonb_build_object(
    'listPrice', v_p.price_egp,
    'viaLink', v_link,
    'discountPct', case
      when v_p.owner_type <> 'merchant' then 0
      when v_link then v_p.link_pct
      else v_p.direct_pct end,
    'price', case
      when v_p.owner_type <> 'merchant' then v_p.price_egp
      when v_link then round(v_p.price_egp * (1 - v_p.link_pct / 100), 2)
      else round(v_p.price_egp * (1 - v_p.direct_pct / 100), 2) end
  );
end;
$$;

revoke all on function public.product_offer(uuid, jsonb) from public;
grant execute on function public.product_offer(uuid, jsonb) to anon, authenticated;
