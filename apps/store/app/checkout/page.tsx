import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { CLICKS_COOKIE, clickIds } from '~/lib/clicks';
import {
  asArray,
  firstImage,
  type ProductColor,
  type ProductSize,
} from '~/lib/format';
import { getSupabase } from '~/lib/supabase-server';

import { CheckoutForm, type CartLine } from './checkout-form';

export const metadata: Metadata = {
  title: 'إتمام الطلب',
  robots: { index: false },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function int(value: string | undefined) {
  if (value == null || !/^\d{1,2}$/.test(value)) return null;
  return Number(value);
}

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string; q?: string; c?: string; s?: string }>;
}) {
  const params = await searchParams;
  const productId = params.p && UUID.test(params.p) ? params.p : null;
  if (!productId) redirect('/');

  const here = `/checkout?${new URLSearchParams(
    Object.entries(params).filter(
      (e): e is [string, string] => typeof e[1] === 'string',
    ),
  ).toString()}`;

  const supabase = await getSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/auth?next=${encodeURIComponent(here)}`);

  const [productRes, profileRes, addressesRes, govRes, payRes] =
    await Promise.all([
      supabase
        .from('products')
        .select(
          'id, slug, name_ar, colors, sizes, product_media(url, sort_order)',
        )
        .eq('id', productId)
        .maybeSingle(),
      supabase
        .from('customers')
        .select('full_name, phone')
        .eq('id', user.id)
        .maybeSingle(),
      supabase
        .from('addresses')
        .select(
          'id, label, recipient_name, phone, governorate_id, area, street, building, floor, apartment, landmark, is_default',
        )
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase
        .from('governorates')
        .select('id, name_ar, shipping_base_egp')
        .order('sort_order'),
      supabase.rpc('payment_options'),
    ]);

  const product = productRes.data;
  if (!product) {
    return (
      <div className="card stack">
        <h1>المنتج ده مبقاش متاح</h1>
        <Link href="/" className="link-btn">
          شوف منتجات تانية
        </Link>
      </div>
    );
  }

  const colors = asArray<ProductColor>(product.colors);
  const sizes = asArray<ProductSize>(product.sizes);
  const color = colors.length
    ? Math.min(int(params.c) ?? 0, colors.length - 1)
    : null;
  const size = sizes.length
    ? Math.min(int(params.s) ?? 0, sizes.length - 1)
    : null;
  const qty = Math.min(Math.max(int(params.q) ?? 1, 1), 20);

  const line: CartLine = {
    productId: product.id,
    slug: product.slug,
    name: product.name_ar,
    image: firstImage(product.product_media),
    options: [
      color != null ? colors[color]?.name_ar : null,
      size != null ? sizes[size]?.label : null,
    ]
      .filter(Boolean)
      .join(' · '),
    qty,
    colorIndex: color,
    sizeIndex: size,
  };

  const store = await cookies();
  const payments = (payRes.data ?? { methods: [], hold_hours: 2 }) as {
    methods: Array<{ method: 'instapay' | 'wallet'; pay_to: string }>;
    hold_hours: number;
  };

  return (
    <CheckoutForm
      line={line}
      clicks={clickIds(store.get(CLICKS_COOKIE)?.value)}
      email={user.email ?? ''}
      profile={profileRes.data ?? null}
      addresses={addressesRes.data ?? []}
      governorates={(govRes.data ?? []).map((g) => ({
        id: g.id,
        name: g.name_ar,
        deliverable: g.shipping_base_egp != null,
      }))}
      payments={payments}
    />
  );
}
