'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import {
  egp,
  priceFor,
  type ProductColor,
  type ProductSize,
} from '~/lib/format';

export function BuyBox({
  productId,
  listPrice,
  discountPct,
  colors,
  sizes,
  defaultSize,
  inStock,
}: {
  productId: string;
  listPrice: number;
  discountPct: number;
  colors: ProductColor[];
  sizes: ProductSize[];
  defaultSize: number | null;
  inStock: boolean;
}) {
  const router = useRouter();
  const [color, setColor] = useState<number | null>(
    colors.length > 0 ? 0 : null,
  );
  const [size, setSize] = useState<number | null>(
    sizes.length > 0 ? (defaultSize ?? 0) : null,
  );
  const [qty, setQty] = useState(1);

  const delta = size != null ? Number(sizes[size]?.price_delta ?? 0) : 0;
  const unit = priceFor(listPrice + delta, discountPct);

  function buy() {
    const q = new URLSearchParams({ p: productId, q: String(qty) });
    if (color != null) q.set('c', String(color));
    if (size != null) q.set('s', String(size));
    router.push(`/checkout?${q.toString()}`);
  }

  return (
    <div className="card stack">
      {colors.length > 0 ? (
        <div className="field">
          <label>اللون: {colors[color ?? 0]?.name_ar}</label>
          <div className="options">
            {colors.map((c, i) => (
              <button
                key={c.name_ar}
                type="button"
                className={`opt ${color === i ? 'on' : ''}`}
                onClick={() => setColor(i)}
              >
                {c.hex ? (
                  <span className="swatch" style={{ background: c.hex }} />
                ) : null}
                {c.name_ar}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {sizes.length > 0 ? (
        <div className="field">
          <label>المقاس</label>
          <div className="options">
            {sizes.map((s, i) => (
              <button
                key={s.label}
                type="button"
                className={`opt ${size === i ? 'on' : ''}`}
                onClick={() => setSize(i)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div className="qty" aria-label="الكمية">
          <button
            type="button"
            onClick={() => setQty((x) => Math.min(20, x + 1))}
            aria-label="زوّد"
          >
            +
          </button>
          <span className="num">{qty}</span>
          <button
            type="button"
            onClick={() => setQty((x) => Math.max(1, x - 1))}
            aria-label="قلّل"
          >
            −
          </button>
        </div>
        <div className="num" style={{ fontWeight: 800 }}>
          {egp(unit * qty)}
        </div>
      </div>

      <button type="button" className="btn" disabled={!inStock} onClick={buy}>
        {inStock ? 'اشتري دلوقتي' : 'خلص من المخزن'}
      </button>
    </div>
  );
}
