import 'server-only';

import type { Database } from '@kit/supabase/database';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  WITHDRAWAL_METHOD_AR,
  WITHDRAWAL_STATUS_AR,
} from '../../../affiliates/_lib/affiliates.constants';
import {
  ORDER_STATUS_AR,
  PAYMENT_AR,
  PAYMENT_STATUS_AR,
} from '../../../orders/_lib/orders.constants';
import { EXPENSE_CATEGORY_AR, PAID_FROM_AR } from '../finance.constants';
import { monthEnd, PNL_ROWS, pnlValue } from '../pnl';
import { loadPnl } from './finance.loader';

export { EXPORTS, type ExportKind } from '../finance.constants';
import type { ExportKind } from '../finance.constants';

type Cell = string | number | null | undefined;

/** One CSV cell. Text that a spreadsheet would run as a formula is prefixed with a quote. */
function cell(v: Cell) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** UTF-8 with a BOM and CRLF, so Excel opens Arabic text correctly. */
export function toCsv(header: string[], rows: Cell[][]) {
  return (
    '﻿' +
    [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') +
    '\r\n'
  );
}

/** The UTC instant of midnight in Cairo on a day (Egypt moves between +02 and +03). */
export function cairoMidnight(day: string) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  });
  for (const offset of ['+02:00', '+03:00']) {
    const t = new Date(`${day}T00:00:00${offset}`);
    const parts = Object.fromEntries(
      fmt.formatToParts(t).map((p) => [p.type, p.value]),
    );
    if (
      `${parts.year}-${parts.month}-${parts.day}` === day &&
      parts.hour === '00'
    ) {
      return t.toISOString();
    }
  }
  return new Date(`${day}T00:00:00+02:00`).toISOString();
}

function nextDay(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function cairoTime(iso: string | null) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(new Date(iso))
    .replace(',', '');
}

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Reads every page of a query (PostgREST returns at most 1000 rows at a time). */
async function all<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

export async function buildExport(kind: ExportKind, month: string) {
  const client = getSupabaseServerClient<Database>();
  const from = month;
  const to = monthEnd(month);
  const start = cairoMidnight(from);
  const end = cairoMidnight(nextDay(to));
  const inMonth = (col: string) => `and(${col}.gte.${start},${col}.lt.${end})`;

  switch (kind) {
    case 'ledger': {
      const accounts = new Map(
        (
          (await client.from('ledger_accounts').select('code, name_ar')).data ??
          []
        ).map((a) => [a.code, a.name_ar]),
      );
      const entries = await all((a, b) =>
        client
          .from('ledger_entries')
          .select(
            'code, kind, entry_date, posted_at, memo, posted_by_name, ledger_lines ( account, debit, credit, merchants ( store_name ), affiliates ( code, name ) )',
          )
          .gte('entry_date', from)
          .lte('entry_date', to)
          .order('entry_date')
          .order('code')
          .range(a, b),
      );
      const rows: Cell[][] = [];
      for (const e of entries) {
        for (const l of e.ledger_lines ?? []) {
          rows.push([
            e.entry_date,
            e.code,
            e.kind,
            e.memo,
            l.account,
            accounts.get(l.account) ?? l.account,
            l.merchants?.store_name,
            l.affiliates ? `${l.affiliates.name} (${l.affiliates.code})` : null,
            n(l.debit),
            n(l.credit),
            e.posted_by_name,
            cairoTime(e.posted_at),
          ]);
        }
      }
      return {
        header: [
          'اليوم',
          'القيد',
          'النوع',
          'البيان',
          'كود الحساب',
          'الحساب',
          'التاجر',
          'البيّاع',
          'مدين',
          'دائن',
          'سجّله',
          'وقت التسجيل',
        ],
        rows,
      };
    }

    case 'orders': {
      const orders = await all((a, b) =>
        client
          .from('orders')
          .select(
            'code, created_at, status, payment_status, payment_method, payment_reference, customer_name, governorate, list_total_egp, discount_egp, subtotal_egp, shipping_fee_egp, service_fee_egp, total_egp, affiliate_code, payment_confirmed_at, delivered_at, refunded_at, refund_reference',
          )
          .or(inMonth('created_at'))
          .order('created_at')
          .range(a, b),
      );
      return {
        header: [
          'الطلب',
          'وقت الطلب',
          'الحالة',
          'الدفع',
          'طريقة الدفع',
          'مرجع الدفع',
          'العميل',
          'المحافظة',
          'قبل الخصم',
          'الخصم',
          'المنتجات',
          'الشحن',
          'رسوم الخدمة',
          'الإجمالي',
          'كود البيّاع',
          'اتأكد الدفع',
          'اتسلّم',
          'الفلوس رجعت',
          'مرجع الرد',
        ],
        rows: orders.map((o) => [
          o.code,
          cairoTime(o.created_at),
          ORDER_STATUS_AR[o.status as keyof typeof ORDER_STATUS_AR] ?? o.status,
          PAYMENT_STATUS_AR[
            o.payment_status as keyof typeof PAYMENT_STATUS_AR
          ] ?? o.payment_status,
          PAYMENT_AR[o.payment_method ?? ''] ?? o.payment_method,
          o.payment_reference,
          o.customer_name,
          o.governorate,
          n(o.list_total_egp),
          n(o.discount_egp),
          n(o.subtotal_egp),
          n(o.shipping_fee_egp),
          n(o.service_fee_egp),
          n(o.total_egp),
          o.affiliate_code,
          cairoTime(o.payment_confirmed_at),
          cairoTime(o.delivered_at),
          cairoTime(o.refunded_at),
          o.refund_reference,
        ]),
      };
    }

    case 'settlements': {
      const list = await all((a, b) =>
        client
          .from('merchant_settlements')
          .select(
            'code, merchant_name, period_label, gross_egp, fee_egp, refund_egp, net_egp, status, legacy, created_at, settled_at, payout_method, payout_reference, paid_by_name',
          )
          .or(`${inMonth('created_at')},${inMonth('settled_at')}`)
          .order('created_at')
          .range(a, b),
      );
      return {
        header: [
          'التسوية',
          'التاجر',
          'الفترة',
          'المبيعات',
          'رسوم السوق',
          'المرتجعات',
          'الصافي',
          'الحالة',
          'اتجهزت',
          'اتحوّلت',
          'طريقة التحويل',
          'مرجع التحويل',
          'حوّلها',
        ],
        rows: list.map((s) => [
          s.code,
          s.merchant_name,
          s.period_label,
          n(s.gross_egp),
          n(s.fee_egp),
          n(s.refund_egp),
          n(s.net_egp),
          s.legacy ? 'نموذج قديم' : s.status === 'paid' ? 'اتحوّل' : 'مستحق',
          cairoTime(s.created_at),
          cairoTime(s.settled_at),
          WITHDRAWAL_METHOD_AR[s.payout_method ?? ''] ?? s.payout_method,
          s.payout_reference,
          s.paid_by_name,
        ]),
      };
    }

    case 'withdrawals': {
      const list = await all((a, b) =>
        client
          .from('affiliate_withdrawals')
          .select(
            'code, amount_egp, method, account_masked, status, requested_at, paid_at, reference, paid_by_name, rejection_reason, affiliates ( code, name )',
          )
          .or(`${inMonth('requested_at')},${inMonth('paid_at')}`)
          .order('requested_at')
          .range(a, b),
      );
      return {
        header: [
          'السحب',
          'البيّاع',
          'كود البيّاع',
          'المبلغ',
          'الطريقة',
          'الحساب',
          'الحالة',
          'اتطلب',
          'اتحوّل',
          'مرجع التحويل',
          'حوّله',
          'سبب الرفض',
        ],
        rows: list.map((w) => [
          w.code,
          w.affiliates?.name,
          w.affiliates?.code,
          n(w.amount_egp),
          WITHDRAWAL_METHOD_AR[w.method] ?? w.method,
          w.account_masked,
          WITHDRAWAL_STATUS_AR[w.status] ?? w.status,
          cairoTime(w.requested_at),
          cairoTime(w.paid_at),
          w.reference,
          w.paid_by_name,
          w.rejection_reason,
        ]),
      };
    }

    case 'expenses': {
      const list = await all((a, b) =>
        client
          .from('expenses')
          .select(
            'code, spent_on, category, description, amount_egp, paid_from, reference, created_by_name, created_at, reversed_at, reverse_reason, reversed_by_name, entry:ledger_entries!expenses_entry_id_fkey ( code ), reversal:ledger_entries!expenses_reversal_entry_id_fkey ( code )',
          )
          .gte('spent_on', from)
          .lte('spent_on', to)
          .order('spent_on')
          .order('code')
          .range(a, b),
      );
      return {
        header: [
          'المصروف',
          'يخص يوم',
          'النوع',
          'الوصف',
          'المبلغ',
          'اتدفع من',
          'رقم العملية',
          'القيد',
          'سجّلته',
          'وقت التسجيل',
          'الحالة',
          'سبب الإلغاء',
          'قيد الإلغاء',
          'لغته',
        ],
        rows: list.map((x) => [
          x.code,
          x.spent_on,
          EXPENSE_CATEGORY_AR[x.category as keyof typeof EXPENSE_CATEGORY_AR] ??
            x.category,
          x.description,
          n(x.amount_egp),
          PAID_FROM_AR[x.paid_from] ?? x.paid_from,
          x.reference,
          x.entry?.code,
          x.created_by_name,
          cairoTime(x.created_at),
          x.reversed_at ? 'اتلغى' : 'ساري',
          x.reverse_reason,
          x.reversal?.code,
          x.reversed_by_name,
        ]),
      };
    }

    case 'pnl': {
      const points = (await loadPnl(from, to)) ?? [];
      return {
        header: [
          'البند',
          'طلبات مباشرة',
          'عن طريق بيّاع',
          'مش طلبات',
          'الإجمالي',
        ],
        rows: PNL_ROWS.map((r) => [
          r.label,
          pnlValue(points, r, month, 'direct'),
          pnlValue(points, r, month, 'link'),
          pnlValue(points, r, month, 'none'),
          pnlValue(points, r, month),
        ]),
      };
    }
  }
}
