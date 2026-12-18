'use client';

import { useState } from 'react';

import { Button } from '@kit/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import { updateCategoryDiscountAction } from '../_lib/server/commissions.actions';
import type { CategoryDiscount } from '../_lib/server/commissions.loader';

const FIELDS = [
  ['discount_min_pct', 'أقل خصم'],
  ['discount_max_pct', 'أعلى خصم'],
  ['link_customer_pct', 'لينك: العميل'],
  ['link_platform_pct', 'لينك: بياعين'],
  ['direct_customer_pct', 'مباشر: العميل'],
] as const;

type Field = (typeof FIELDS)[number][0];

function fmt(n: number) {
  return Math.round(n).toLocaleString('en-EG');
}

/** Problems the database would refuse, shown before saving. */
function problems(v: Record<Field, number>) {
  const list: string[] = [];
  if (
    !(v.discount_min_pct > 0) ||
    v.discount_min_pct > v.discount_max_pct ||
    v.discount_max_pct > 90
  ) {
    list.push('أقل خصم لازم يكون أكبر من صفر ومش أكبر من أعلى خصم (لحد 90%)');
  }
  if (v.link_customer_pct + v.link_platform_pct > v.discount_min_pct) {
    list.push(
      'نصيب العميل وبياعين في اللينك أكبر من أقل خصم، فالبيّاع ممكن ما ياخدش حاجة',
    );
  }
  if (v.direct_customer_pct > v.discount_min_pct) {
    list.push('خصم الشراء المباشر أكبر من أقل خصم، فبياعين هتدفع من جيبها');
  }
  if (
    v.direct_customer_pct >= v.link_customer_pct &&
    !(v.direct_customer_pct === 0 && v.link_customer_pct === 0)
  ) {
    list.push('خصم الشراء المباشر لازم يبقى أقل من نصيب العميل في اللينك');
  }
  return list;
}

function Row({
  category,
  pending,
  run,
}: {
  category: CategoryDiscount;
  pending: boolean;
  run: (action: () => Promise<unknown>, ok: string) => void;
}) {
  const [v, setV] = useState<Record<Field, number>>({
    discount_min_pct: category.discount_min_pct,
    discount_max_pct: category.discount_max_pct,
    link_customer_pct: category.link_customer_pct,
    link_platform_pct: category.link_platform_pct,
    direct_customer_pct: category.direct_customer_pct,
  });

  const dirty = FIELDS.some(([key]) => v[key] !== category[key]);
  const issues = problems(v);

  // Example: a 1,000 EGP product at the lowest discount in this category.
  const price = 1000;
  const d = v.discount_min_pct;
  const seller = d - v.link_customer_pct - v.link_platform_pct;
  const directPlatform = d - v.direct_customer_pct;

  return (
    <TableRow>
      <TableCell className="align-top font-semibold">
        {category.name_ar}
      </TableCell>
      {FIELDS.map(([key]) => (
        <TableCell key={key} className="align-top">
          <input
            className="by-cell-input"
            style={{ width: 64 }}
            inputMode="decimal"
            value={v[key]}
            onChange={(e) =>
              setV((prev) => ({ ...prev, [key]: Number(e.target.value) || 0 }))
            }
          />
          <span className="text-muted-foreground ms-1 text-xs">%</span>
        </TableCell>
      ))}
      <TableCell className="min-w-[260px] align-top text-[12px] leading-6">
        {issues.length ? (
          <ul className="text-[#B3261E]">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        ) : (
          <>
            <div>
              منتج بـ <b className="num">{fmt(price)}</b> وخصم{' '}
              <b className="num">{d}%</b>: التاجر ياخد{' '}
              <b className="num">{fmt(price * (1 - d / 100))}</b>
            </div>
            <div className="text-muted-foreground">
              لينك: العميل يوفّر {fmt((price * v.link_customer_pct) / 100)}،
              البيّاع {fmt((price * seller) / 100)}، بياعين{' '}
              {fmt((price * v.link_platform_pct) / 100)}
            </div>
            <div className="text-muted-foreground">
              مباشر: العميل يوفّر {fmt((price * v.direct_customer_pct) / 100)}،
              بياعين {fmt((price * directPlatform) / 100)}
            </div>
          </>
        )}
      </TableCell>
      <TableCell className="align-top">
        <Button
          size="sm"
          className="h-8 rounded-lg text-[12px] font-bold"
          disabled={pending || !dirty || issues.length > 0}
          onClick={() =>
            run(
              () =>
                updateCategoryDiscountAction({
                  categoryId: category.category_id,
                  minPct: v.discount_min_pct,
                  maxPct: v.discount_max_pct,
                  linkCustomerPct: v.link_customer_pct,
                  linkPlatformPct: v.link_platform_pct,
                  directCustomerPct: v.direct_customer_pct,
                }),
              `اتحفظت حدود خصم ${category.name_ar} · عمولة البيّاع اتحدثت لمنتجات القسم`,
            )
          }
        >
          احفظ
        </Button>
      </TableCell>
    </TableRow>
  );
}

export function CategoryDiscounts({
  categories,
  pending,
  run,
}: {
  categories: CategoryDiscount[];
  pending: boolean;
  run: (action: () => Promise<unknown>, ok: string) => void;
}) {
  return (
    <div className="by-card space-y-4">
      <div>
        <h2 className="text-[15px] font-bold">حدود الخصم وتقسيمه لكل قسم</h2>
        <p className="text-muted-foreground mt-1 text-[12.5px] leading-6">
          التاجر بيدي بياعين نسبة خصم واحدة على كل منتج، جوه حدود القسم. في
          الشراء من لينك الخصم بيتقسم بين العميل وبياعين، والباقي للبيّاع. في
          الشراء المباشر العميل ياخد خصم صغير والباقي لبياعين. كل النسب من سعر
          المنتج.
        </p>
      </div>
      <div className="border-border overflow-x-auto rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow className="bg-[#F8F7FC] hover:bg-[#F8F7FC]">
              <TableHead className="text-right font-bold">القسم</TableHead>
              {FIELDS.map(([key, label]) => (
                <TableHead key={key} className="text-right font-bold">
                  {label}
                </TableHead>
              ))}
              <TableHead className="text-right font-bold">مثال</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {categories.map((category) => (
              <Row
                key={category.category_id}
                category={category}
                pending={pending}
                run={run}
              />
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="by-note !mb-0">
        منتج تاجر بخصم برّه حدود القسم ما يتنشرش. لو التاجر غيّر خصم منتج منشور
        لبرّه الحدود، المنتج بيرجع للمراجعة. تغيير الحدود ما بيقفلش المنتجات
        المنشورة، لكن بيتطبق على أي تغيير جاي.
      </p>
    </div>
  );
}
