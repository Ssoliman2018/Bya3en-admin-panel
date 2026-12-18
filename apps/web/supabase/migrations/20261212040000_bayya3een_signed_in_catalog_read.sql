-- Bayya3een | بياعين — signed-in shoppers can see the catalogue.
--
-- products_public_read was granted to `anon` only, so the moment a customer
-- (or a merchant browsing other stores) signed in, live products vanished:
-- the product page failed with "Cannot coerce the result to a single JSON
-- object" and lists came back empty. Every other catalogue table already
-- covers `authenticated`; this brings products in line. Same rule, same
-- visibility checks, nothing wider.

alter policy products_public_read on public.products to anon, authenticated;

grant execute on function public.merchant_storefront_visible(uuid) to anon, authenticated;
