import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { cache } from 'react';

import { CLICKS_COOKIE, clickIds } from '~/lib/clicks';
import {
  asArray,
  egp,
  priceFor,
  type ProductColor,
  type ProductSize,
  type ProductSpec,
} from '~/lib/format';
import { getSupabase } from '~/lib/supabase-server';

import { BuyBox } from './buy-box';

type Props = { params: Promise<{ slug: string }> };

const loadProduct = cache(async (slug: string) => {
  const supabase = await getSupabase();
  const { data } = await supabase
    .from('products')
    .select(
      'id, slug, name_ar, brand, description_ar, highlights_ar, specs, colors, sizes, default_size_index, stock, price_egp, owner_type, merchant_storefronts(store_name), product_media(url, sort_order)',
    )
    .eq('slug', slug)
    .eq('status', 'live')
    .eq('is_hidden', false)
    .maybeSingle();
  return data;
});

function storeName(value: unknown) {
  const row = Array.isArray(value) ? value[0] : value;
  return (row as { store_name?: string } | null)?.store_name ?? null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await loadProduct(decodeURIComponent(slug));
  if (!product) return { title: 'المنتج مش موجود' };

  const images = [...(product.product_media ?? [])].sort(
    (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0),
  );
  const description =
    product.description_ar?.slice(0, 160) ||
    (product.highlights_ar ?? []).join(' · ') ||
    `${egp(product.price_egp)} · الشحن علينا`;
  const title = `${product.name_ar} · ${egp(product.price_egp)}`;

  return {
    title: product.name_ar,
    description,
    alternates: { canonical: `/p/${product.slug}` },
    openGraph: {
      title,
      description,
      url: `/p/${product.slug}`,
      siteName: 'بيّاعين',
      locale: 'ar_EG',
      type: 'website',
      images: images
        .slice(0, 1)
        .map((m) => ({ url: m.url, alt: product.name_ar })),
    },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const product = await loadProduct(decodeURIComponent(slug));
  if (!product) notFound();

  const supabase = await getSupabase();
  const store = await cookies();
  const { data: offerData } = await supabase.rpc('product_offer', {
    p_product: product.id,
    p_clicks: clickIds(store.get(CLICKS_COOKIE)?.value),
  });
  const offer = (offerData ?? {
    listPrice: product.price_egp,
    price: product.price_egp,
    viaLink: false,
    discountPct: 0,
  }) as {
    listPrice: number;
    price: number;
    viaLink: boolean;
    discountPct: number;
  };

  const images = [...(product.product_media ?? [])].sort(
    (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0),
  );
  const colors = asArray<ProductColor>(product.colors);
  const sizes = asArray<ProductSize>(product.sizes);
  const specs = asArray<ProductSpec>(product.specs);
  const list = Number(offer.listPrice);
  const pct = Number(offer.discountPct);
  const seller = storeName(product.merchant_storefronts);

  return (
    <div className="product">
      <div className="gallery">
        {images[0] ? (
          <img
            className="gallery-main"
            src={images[0].url}
            alt={product.name_ar}
          />
        ) : null}
        {images.length > 1 ? (
          <div className="thumbs">
            {images.slice(1, 6).map((m) => (
              <img key={m.url} src={m.url} alt="" loading="lazy" />
            ))}
          </div>
        ) : null}
      </div>

      <div className="stack">
        <div className="card">
          {seller ? <div className="store-name">من {seller}</div> : null}
          <h1>{product.name_ar}</h1>
          {product.brand && product.brand !== seller ? (
            <div className="muted small">{product.brand}</div>
          ) : null}
          <div className="price-row">
            <span className="price num">{egp(priceFor(list, pct))}</span>
            {pct > 0 ? <span className="was num">{egp(list)}</span> : null}
            {offer.viaLink ? (
              <span className="pill green">
                خصم اللينك <bdi>{pct}%</bdi>
              </span>
            ) : pct > 0 ? (
              <span className="pill">
                خصم <bdi>{pct}%</bdi>
              </span>
            ) : null}
          </div>
          <div className="muted small">
            الشحن بيتحسب حسب المحافظة في صفحة الطلب.
          </div>
        </div>

        <BuyBox
          productId={product.id}
          listPrice={list}
          discountPct={pct}
          colors={colors}
          sizes={sizes}
          defaultSize={product.default_size_index}
          inStock={(product.stock ?? 0) > 0}
        />

        {(product.highlights_ar ?? []).length > 0 ? (
          <div className="card">
            <h2>أهم المميزات</h2>
            <ul className="list">
              {(product.highlights_ar ?? []).map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {specs.length > 0 ? (
          <div className="card">
            <h2>المواصفات</h2>
            <table className="specs">
              <tbody>
                {specs.map((s) => (
                  <tr key={s.label}>
                    <td>{s.label}</td>
                    <td>{s.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {product.description_ar ? (
          <div className="card">
            <h2>الوصف</h2>
            <p style={{ margin: 0, whiteSpace: 'pre-line' }}>
              {product.description_ar}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
