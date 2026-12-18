import Link from 'next/link';

import { egp, firstImage } from '~/lib/format';
import { getSupabase } from '~/lib/supabase-server';

export default async function Home() {
  const supabase = await getSupabase();
  const { data } = await supabase
    .from('products')
    .select(
      'id, slug, name_ar, price_egp, owner_type, product_media(url, sort_order)',
    )
    .eq('status', 'live')
    .eq('is_hidden', false)
    .not('slug', 'is', null)
    .order('sold_count', { ascending: false })
    .limit(12);

  return (
    <div className="stack">
      <section className="card">
        <h1>اشتري من تجار مصريين، والشحن علينا</h1>
        <p className="muted" style={{ margin: 0 }}>
          الدفع مقدّم بإنستاباي أو محفظة موبايل، والفلوس بتوصل للتاجر بعد ما
          الطلب يوصلك. ولو فتحت منتج من لينك بيّاع، بتاخد خصم اللينك.
        </p>
      </section>
      <div className="grid">
        {(data ?? []).map((p) => {
          const img = firstImage(p.product_media);
          return (
            <Link key={p.id} href={`/p/${p.slug}`} className="tile">
              {img ? <img src={img} alt="" loading="lazy" /> : null}
              <div className="tile-body">
                <div className="tile-name">{p.name_ar}</div>
                <div className="num" style={{ fontWeight: 800, marginTop: 4 }}>
                  {egp(p.price_egp)}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
