'use client';

import { useState, useTransition } from 'react';

import { useRouter } from 'next/navigation';

import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';

import { updateProductDiscountAction } from '../_lib/server/products.actions';
import type { CatalogProduct } from '../_lib/server/products.loader';

function fmt(n: number) {
  return Math.round(n).toLocaleString('en-EG');
}

/** Null when the product has no discount or its category has no limits. */
export function discountInRange(product: CatalogProduct): boolean | null {
  const c = product.categories;
  if (
    product.discount_pct == null ||
    c?.discount_min_pct == null ||
    c.discount_max_pct == null
  ) {
    return null;
  }
  const d = Number(product.discount_pct);
  return d >= Number(c.discount_min_pct) && d <= Number(c.discount_max_pct);
}

export function DiscountCard({ product }: { product: CatalogProduct }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const c = product.categories;
  const [draft, setDraft] = useState(
    product.discount_pct != null ? Number(product.discount_pct) : 0,
  );

  const price = Number(product.price_egp);
  const min = Number(c?.discount_min_pct ?? 0);
  const max = Number(c?.discount_max_pct ?? 0);
  const cl = Number(c?.link_customer_pct ?? 0);
  const bl = Number(c?.link_platform_pct ?? 0);
  const cd = Number(c?.direct_customer_pct ?? 0);
  const d = draft;
  const inRange = d >= min && d <= max;
  const amount = (pct: number) => (price * pct) / 100;

  return (
    <form
      className="border-border grid gap-3 rounded-xl border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          try {
            await updateProductDiscountAction({
              productId: product.id,
              discountPct: d,
            });
            toast.success('اتحفظت نسبة الخصم');
            router.refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : 'فشل الحفظ');
          }
        });
      }}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[13px] font-bold">خصم التاجر لبياعين</h3>
        <span className="text-muted-foreground text-[12px]">
          حدود القسم: <span className="num">{min}%</span> لـ{' '}
          <span className="num">{max}%</span>
        </span>
      </div>

      <div className="grid gap-2 sm:grid-cols-[160px_1fr] sm:items-end">
        <div className="grid gap-2">
          <Label htmlFor="discountPct" className="text-[12.5px] font-bold">
            نسبة الخصم %
          </Label>
          <Input
            id="discountPct"
            type="number"
            min={0.01}
            max={99.99}
            step="0.01"
            required
            className="h-10 rounded-[10px]"
            value={draft}
            onChange={(e) => setDraft(Number(e.target.value) || 0)}
          />
        </div>
        {!inRange ? (
          <div className="rounded-xl border border-[#F3A9A3] bg-[#FDE7E5] px-3 py-2 text-[12.5px] font-medium text-[#B3261E]">
            الخصم برّه حدود القسم، فالمنتج ما ينفعش يتنشر بيه.
          </div>
        ) : null}
      </div>

      {d > 0 ? (
        <ul className="text-[12.5px] leading-7">
          <li>
            التاجر ياخد <b className="num">{fmt(price - amount(d))}</b> من{' '}
            <span className="num">{fmt(price)}</span> EGP
          </li>
          <li className="text-muted-foreground">
            من لينك: العميل يوفّر <span className="num">{fmt(amount(cl))}</span>،
            البيّاع ياخد{' '}
            <span className="num">{fmt(amount(Math.max(d - cl - bl, 0)))}</span>{' '}
            (<span className="num">{Math.max(d - cl - bl, 0).toFixed(2)}%</span>
            )، بياعين <span className="num">{fmt(amount(bl))}</span>
          </li>
          <li className="text-muted-foreground">
            شراء مباشر: العميل يوفّر{' '}
            <span className="num">{fmt(amount(cd))}</span>، بياعين{' '}
            <span className="num">{fmt(amount(Math.max(d - cd, 0)))}</span>
          </li>
        </ul>
      ) : null}

      <Button
        type="submit"
        variant="outline"
        disabled={pending || d === Number(product.discount_pct ?? 0)}
      >
        {pending ? 'جاري الحفظ...' : 'حفظ نسبة الخصم'}
      </Button>
    </form>
  );
}
