/*
 * Bayya3een | بياعين — RLS hardening (Phase 0 audit)
 *
 * Closes four holes found by probing each role against every table:
 *
 * 1. Orders were open to anyone holding the public anon key: read every
 *    order and order item, and insert orders/items with any status, price,
 *    total or affiliate code. No app uses these grants. Guest checkout will
 *    come back as a security definer RPC that prices the order server-side.
 *
 * 2. A merchant could update any column of its own merchants row, e.g.
 *    activate a pending store or set its marketplace fee to 0. The vendor
 *    panel changes merchant data only through merchant_* RPCs.
 *
 * 3. A merchant could update any column of its own products, e.g. publish
 *    without review (status = 'live'), change commission, rank or rating.
 *    The vendor panel uses merchant_update_product, which limits the fields.
 *
 * 4. Any signed-in account could upload, overwrite or delete every file in
 *    the public product_images and home_banners buckets. Only the admin
 *    panel writes there today, so writes are limited to platform admins.
 */

-- 1. Orders: no direct anon access.
drop policy if exists orders_anon_insert on public.orders;
drop policy if exists orders_anon_select on public.orders;
drop policy if exists order_items_anon_insert on public.order_items;
drop policy if exists order_items_anon_select on public.order_items;

revoke all on public.orders from anon;
revoke all on public.order_items from anon;

-- 2. Merchants: own row is read-only; changes go through merchant_* RPCs.
drop policy if exists merchants_own_update on public.merchants;

-- 3. Products: merchants edit through merchant_update_product only.
drop policy if exists products_merchant_update on public.products;

-- 4. Storage: only platform admins write to the public catalog buckets.
drop policy if exists product_images_storage_auth_write on storage.objects;
drop policy if exists home_banners_storage_auth_write on storage.objects;
-- Same rule under another name, created outside the migrations on some databases.
drop policy if exists home_banners_auth_write on storage.objects;

drop policy if exists product_images_storage_admin_write on storage.objects;
create policy product_images_storage_admin_write
  on storage.objects for all
  to authenticated
  using (bucket_id = 'product_images' and public.is_platform_admin())
  with check (bucket_id = 'product_images' and public.is_platform_admin());

drop policy if exists home_banners_storage_admin_write on storage.objects;
create policy home_banners_storage_admin_write
  on storage.objects for all
  to authenticated
  using (bucket_id = 'home_banners' and public.is_platform_admin())
  with check (bucket_id = 'home_banners' and public.is_platform_admin());
