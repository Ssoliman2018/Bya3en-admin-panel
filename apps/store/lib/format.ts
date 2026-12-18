const money = new Intl.NumberFormat('en-EG', { maximumFractionDigits: 2 });

export function egp(value: number | string | null | undefined) {
  return `${money.format(Number(value ?? 0))} ج`;
}

export function priceFor(list: number, discountPct: number) {
  return Math.round(list * (1 - discountPct / 100) * 100) / 100;
}

export type ProductColor = { name_ar: string; hex?: string };
export type ProductSize = { label: string; price_delta?: number };
export type ProductSpec = { label: string; value: string };

export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function firstImage(
  media: Array<{ url: string; sort_order: number | null }> | null | undefined,
) {
  return (
    [...(media ?? [])].sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0),
    )[0]?.url ?? null
  );
}
