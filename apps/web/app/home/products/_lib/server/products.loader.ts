import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import type { Database } from '@kit/supabase/database';

export type ProductFilter =
  | 'all'
  | 'bayya3een'
  | 'merchant'
  | 'review'
  | 'hidden';

export type CatalogProduct = {
  id: string;
  name_ar: string;
  brand: string | null;
  description_ar: string | null;
  price_egp: number;
  seller_price_egp: number | null;
  compare_at_price_egp: number | null;
  cost_egp: number | null;
  stock: number;
  status: string;
  owner_type: string;
  is_hidden: boolean;
  commission_rate: number | null;
  rejection_reason: string | null;
  category_id: string;
  created_at: string;
  weight_kg: number | null;
  length_cm: number | null;
  width_cm: number | null;
  height_cm: number | null;
  shipping_type: 'standard' | 'bulky' | null;
  discount_pct: number | null;
  categories: {
    name_ar: string;
    discount_min_pct?: number;
    discount_max_pct?: number;
    link_customer_pct?: number;
    link_platform_pct?: number;
    direct_customer_pct?: number;
  } | null;
  merchants: { id: string; store_name: string; status: string } | null;
};

function normalizeProduct(row: Record<string, unknown>): CatalogProduct {
  const categories = row.categories;
  const merchants = row.merchants;

  return {
    ...(row as Omit<CatalogProduct, 'categories' | 'merchants'>),
    categories: Array.isArray(categories)
      ? ((categories[0] as CatalogProduct['categories']) ?? null)
      : ((categories as CatalogProduct['categories']) ?? null),
    merchants: Array.isArray(merchants)
      ? ((merchants[0] as CatalogProduct['merchants']) ?? null)
      : ((merchants as CatalogProduct['merchants']) ?? null),
  };
}

// Cost and the merchant's price are not readable through the products table (customers would see them);
// the admin gets them from admin_product_costs.
async function withCosts(
  client: ReturnType<typeof getSupabaseServerClient<Database>>,
  rows: Array<Record<string, unknown>>,
) {
  if (rows.length === 0) return rows;
  const { data, error } = await client.rpc('admin_product_costs', {
    p_ids: rows.map((r) => String(r.id)),
  });
  if (error) {
    throw error;
  }
  const costs = new Map((data ?? []).map((c) => [c.id, c]));
  return rows.map((r) => ({
    ...r,
    cost_egp: costs.get(String(r.id))?.cost_egp ?? null,
    seller_price_egp: costs.get(String(r.id))?.seller_price_egp ?? null,
  }));
}

const PRODUCT_SELECT =
  'id, name_ar, brand, description_ar, price_egp, compare_at_price_egp, stock, status, owner_type, is_hidden, commission_rate, rejection_reason, category_id, created_at, weight_kg, length_cm, width_cm, height_cm, shipping_type, discount_pct, categories(name_ar, discount_min_pct, discount_max_pct, link_customer_pct, link_platform_pct, direct_customer_pct), merchants(id, store_name, status)';

export async function loadProducts(
  filter: ProductFilter = 'all',
  options: { q?: string; categoryId?: string } = {},
) {
  const client = getSupabaseServerClient();

  let query = client
    .from('products')
    // Shipping columns are newer than the generated types, so the select is untyped.
    .select(PRODUCT_SELECT)
    .order('created_at', { ascending: false });

  if (filter === 'bayya3een') {
    query = query.eq('owner_type', 'bayya3een');
  } else if (filter === 'merchant') {
    query = query.eq('owner_type', 'merchant').neq('status', 'under_review');
  } else if (filter === 'review') {
    query = query.eq('status', 'under_review');
  } else if (filter === 'hidden') {
    query = query.or('is_hidden.eq.true,status.eq.hidden,stock.eq.0');
  }

  if (options.categoryId) {
    query = query.eq('category_id', options.categoryId);
  }

  if (options.q?.trim()) {
    const q = options.q.trim();
    query = query.or(
      `name_ar.ilike.%${q}%,brand.ilike.%${q}%,description_ar.ilike.%${q}%`,
    );
  }

  const { data, error } = await query;

  if (error) {
    throw error;
  }

  const rows = await withCosts(
    client,
    (data ?? []) as unknown as Array<Record<string, unknown>>,
  );

  return rows.map((row) => normalizeProduct(row));
}

export async function loadProductCounts() {
  const client = getSupabaseServerClient();
  const { data, error } = await client
    .from('products')
    .select('owner_type, status, is_hidden, stock');

  if (error) {
    throw error;
  }

  const rows = data ?? [];

  return {
    all: rows.length,
    bayya3een: rows.filter((r) => r.owner_type === 'bayya3een').length,
    merchant: rows.filter(
      (r) => r.owner_type === 'merchant' && r.status !== 'under_review',
    ).length,
    review: rows.filter((r) => r.status === 'under_review').length,
    hidden: rows.filter(
      (r) => r.is_hidden || r.status === 'hidden' || r.stock === 0,
    ).length,
  };
}

export async function loadCategories() {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('categories')
    .select('id, name_ar')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (error) {
    throw error;
  }

  return data ?? [];
}

export async function loadProduct(productId: string) {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('products')
    .select(
      'id, slug, name_ar, name_en, brand, description_ar, category_id, owner_type, merchant_account_id, merchant_id, status, price_egp, compare_at_price_egp, stock, commission_rate, is_hidden, rejection_reason, tags, created_at, updated_at, weight_kg, length_cm, width_cm, height_cm, shipping_type, discount_pct, categories(name_ar, discount_min_pct, discount_max_pct, link_customer_pct, link_platform_pct, direct_customer_pct), merchants(id, store_name, status)',
    )
    .eq('id', productId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return null;
  }

  const [row] = await withCosts(client, [
    data as unknown as Record<string, unknown>,
  ]);

  return normalizeProduct(row!);
}
