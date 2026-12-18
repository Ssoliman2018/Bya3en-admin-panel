/**
 * The profit-and-loss statement built from the ledger (finance_pnl). Each row is a set of P&L lines; a line
 * written '-name' is subtracted. The same definition drives the totals and the drill-down to the orders.
 */

export type PnlChannel = 'direct' | 'link' | 'none';

export type PnlPoint = {
  month: string;
  line: string;
  channel: PnlChannel;
  amount: number;
};

export type PnlRowKind = 'info' | 'revenue' | 'cost' | 'total';

export type PnlRow = {
  key: string;
  label: string;
  hint?: string;
  kind: PnlRowKind;
  lines: string[];
  /** Shown as a count, not money. */
  count?: boolean;
};

export const REVENUE_LINES = [
  'sales_own',
  'marketplace_fee',
  'service_fee_income',
  'shipping_income',
  'return_fee_income',
  'subscription_income',
];

export const OPEX_LINES = [
  'opex_salaries',
  'opex_servers',
  'opex_messages',
  'opex_transfer_fees',
  'opex_marketing',
  'opex_rent',
  'opex_shipping',
  'opex_other',
];

const neg = (lines: string[]) => lines.map((l) => `-${l}`);

export const PNL_ROWS: PnlRow[] = [
  {
    key: 'gmv',
    label: 'مبيعات مسلّمة',
    hint: 'اللي العملاء دفعوه في طلبات اتسلّمت · مش إيراد',
    kind: 'info',
    lines: ['gmv'],
  },
  {
    key: 'returns',
    label: 'مرتجعات',
    hint: 'اللي راجع للعملاء من مرتجعات وصلت',
    kind: 'info',
    lines: ['returns'],
  },
  {
    key: 'sales_own',
    label: 'مبيعات منتجات بياعين',
    kind: 'revenue',
    lines: ['sales_own'],
  },
  {
    key: 'marketplace_fee',
    label: 'رسوم السوق',
    hint: 'بعد عمولات البيّاعين',
    kind: 'revenue',
    lines: ['marketplace_fee'],
  },
  {
    key: 'service_fee_income',
    label: 'رسوم الخدمة',
    kind: 'revenue',
    lines: ['service_fee_income'],
  },
  {
    key: 'shipping_income',
    label: 'الشحن',
    kind: 'revenue',
    lines: ['shipping_income'],
  },
  {
    key: 'return_fee_income',
    label: 'رسوم المرتجعات',
    kind: 'revenue',
    lines: ['return_fee_income'],
  },
  {
    key: 'subscription_income',
    label: 'الاشتراكات',
    hint: 'تجار وبيّاعين',
    kind: 'revenue',
    lines: ['subscription_income'],
  },
  {
    key: 'net_revenue',
    label: 'صافي الإيراد',
    kind: 'total',
    lines: REVENUE_LINES,
  },
  {
    key: 'cost_of_goods',
    label: 'تكلفة البضاعة المبيعة',
    hint: 'منتجات بياعين',
    kind: 'cost',
    lines: ['cost_of_goods'],
  },
  {
    key: 'gross_profit',
    label: 'مجمل الربح',
    kind: 'total',
    lines: [...REVENUE_LINES, '-cost_of_goods'],
  },
  {
    key: 'opex_salaries',
    label: 'مرتبات',
    kind: 'cost',
    lines: ['opex_salaries'],
  },
  {
    key: 'opex_servers',
    label: 'سيرفرات وبرامج',
    kind: 'cost',
    lines: ['opex_servers'],
  },
  {
    key: 'opex_messages',
    label: 'رسائل وإيميلات',
    kind: 'cost',
    lines: ['opex_messages'],
  },
  {
    key: 'opex_transfer_fees',
    label: 'رسوم تحويل وبنوك',
    kind: 'cost',
    lines: ['opex_transfer_fees'],
  },
  {
    key: 'opex_marketing',
    label: 'تسويق وإعلانات',
    kind: 'cost',
    lines: ['opex_marketing'],
  },
  {
    key: 'opex_rent',
    label: 'إيجار ومكتب',
    kind: 'cost',
    lines: ['opex_rent'],
  },
  {
    key: 'opex_shipping',
    label: 'شحن على بياعين',
    kind: 'cost',
    lines: ['opex_shipping'],
  },
  {
    key: 'opex_other',
    label: 'مصاريف تانية',
    kind: 'cost',
    lines: ['opex_other'],
  },
  {
    key: 'opex',
    label: 'إجمالي المصاريف',
    kind: 'total',
    lines: OPEX_LINES,
  },
  {
    key: 'net_profit',
    label: 'صافي الربح',
    kind: 'total',
    lines: [...REVENUE_LINES, '-cost_of_goods', ...neg(OPEX_LINES)],
  },
  {
    key: 'commission',
    label: 'عمولات البيّاعين',
    hint: 'اتخصمت من رسوم السوق',
    kind: 'info',
    lines: ['commission'],
  },
  {
    key: 'merchant',
    label: 'نصيب التجار',
    hint: 'مستحق لهم · مش إيراد',
    kind: 'info',
    lines: ['merchant'],
  },
  {
    key: 'orders',
    label: 'طلبات اتسلّمت',
    kind: 'info',
    lines: ['orders'],
    count: true,
  },
];

export const PNL_ROW = new Map(PNL_ROWS.map((r) => [r.key, r]));

/** The sum of a row in one month, optionally for one channel. */
export function pnlValue(
  points: PnlPoint[],
  row: PnlRow,
  month: string,
  channel?: PnlChannel,
) {
  let total = 0;
  for (const spec of row.lines) {
    const sign = spec.startsWith('-') ? -1 : 1;
    const line = spec.replace(/^-/, '');
    for (const p of points) {
      if (
        p.month === month &&
        p.line === line &&
        (!channel || p.channel === channel)
      ) {
        total += sign * p.amount;
      }
    }
  }
  return Math.round(total * 100) / 100;
}

export function value(
  points: PnlPoint[],
  key: string,
  month: string,
  channel?: PnlChannel,
) {
  const row = PNL_ROW.get(key);
  return row ? pnlValue(points, row, month, channel) : 0;
}

/** 'yyyy-mm-01' for the month of a Cairo date, shifted by n months. */
export function monthStart(date: string, shift = 0) {
  const [y, m] = date.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + shift, 1));
  return d.toISOString().slice(0, 10);
}

export function monthEnd(month: string) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function cairoToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(
    new Date(),
  );
}

export function monthLabel(month: string) {
  return new Date(`${month}T00:00:00`).toLocaleDateString('ar-EG', {
    month: 'long',
    year: 'numeric',
  });
}

/** Rows that are worth showing: totals always, others when some month has a value. */
export function visibleRows(points: PnlPoint[], months: string[]) {
  return PNL_ROWS.filter(
    (r) =>
      r.kind === 'total' ||
      r.key === 'gmv' ||
      months.some((m) => pnlValue(points, r, m) !== 0),
  );
}

export function breakdownHref(
  base: string,
  key: string,
  month: string,
  channel?: PnlChannel,
) {
  const params = new URLSearchParams({ row: key, m: month.slice(0, 7) });
  if (channel) params.set('channel', channel);
  return `${base}/breakdown?${params.toString()}`;
}
