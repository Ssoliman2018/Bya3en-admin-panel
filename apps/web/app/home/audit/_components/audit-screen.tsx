'use client';

import { useMemo, useState } from 'react';

import { CalendarClock, Search, ShieldCheck, Store } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import { AdminPageHeader } from '../../_components/admin-page-header';
import type { AuditEntry } from '../_lib/server/audit.loader';

const TABLE_LABELS: Record<string, string> = {
  admin_team: 'فريق الإدارة',
  admin_roles: 'الأدوار',
  admin_role_permissions: 'صلاحيات الأدوار',
  merchants: 'التجار',
  products: 'المنتجات',
  categories: 'الأقسام',
  orders: 'الطلبات',
  order_items: 'منتجات الطلبات',
  affiliates: 'البيّاعين',
  affiliate_withdrawals: 'سحب البيّاعين',
  category_commission_rates: 'عمولة الأقسام',
  commission_settings: 'إعدادات العمولة',
  commission_campaigns: 'حملات العمولة',
  commission_eligibility: 'شروط العمولة',
  merchant_settlements: 'تسويات التجار',
  finance_ledger: 'دفتر المالية',
  finance_months: 'إقفال الشهور',
  finance_recon: 'المطابقة',
  finance_exports: 'تصدير تقارير المالية',
  finance_month_closes: 'قفل الشهور',
  bank_statements: 'كشوف الحساب',
  bank_statement_lines: 'سطور كشف الحساب',
  recon_entry_notes: 'شرح فروقات المطابقة',
  subscriptions: 'الاشتراكات',
  subscription_payments: 'مدفوعات الاشتراكات',
  subscription_packages: 'باقات الاشتراك',
  subscription_policy: 'سياسة الاشتراك',
  subscription_promos: 'أكواد الخصم',
  home_banners: 'إعلانات الهوم',
  home_featured: 'المميز في الهوم',
};

const ACTION_LABELS: Record<AuditEntry['action'], string> = {
  insert: 'إضافة',
  update: 'تعديل',
  delete: 'حذف',
};

const ACTION_COLORS: Record<AuditEntry['action'], string> = {
  insert: 'bg-emerald-50 text-emerald-700',
  update: 'bg-amber-50 text-amber-700',
  delete: 'bg-rose-50 text-rose-700',
};

const KIND_LABELS: Record<AuditEntry['actorKind'], string> = {
  admin: 'الإدارة',
  merchant: 'تاجر',
  user: 'مستخدم',
  system: 'النظام',
};

const FIELD_LABELS: Record<string, string> = {
  is_active: 'نشط',
  is_hidden: 'مخفي',
  is_paused: 'موقوف',
  status: 'الحالة',
  name: 'الاسم',
  name_ar: 'الاسم',
  store_name: 'اسم المتجر',
  price_egp: 'السعر',
  seller_price_egp: 'سعر التاجر',
  compare_at_price_egp: 'السعر قبل الخصم',
  stock: 'المخزون',
  commission_rate: 'العمولة',
  marketplace_fee_pct: 'رسوم المنصة',
  rejection_reason: 'سبب الرفض',
  role_key: 'الدور',
  total_egp: 'الإجمالي',
  subtotal_egp: 'قبل الشحن',
  shipping_fee_egp: 'الشحن',
  sort_order: 'الترتيب',
  title: 'العنوان',
  amount_egp: 'المبلغ',
};

function show(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (value === true) return 'نعم';
  if (value === false) return 'لا';
  if (typeof value === 'string')
    return value.length > 60 ? `${value.slice(0, 60)}…` : value;
  const text = JSON.stringify(value);
  return text.length > 60 ? `${text.slice(0, 60)}…` : text;
}

function Changes({ entry }: { entry: AuditEntry }) {
  if (entry.action === 'update' && entry.after) {
    const keys = Object.keys(entry.after);
    return (
      <ul className="space-y-0.5 text-[12px]">
        {keys.slice(0, 4).map((key) => (
          <li key={key} dir="rtl">
            <bdi className="font-semibold" title={key}>
              {FIELD_LABELS[key] ?? key}
            </bdi>
            {': '}
            <bdi className="text-muted-foreground line-through">
              {show(entry.before?.[key])}
            </bdi>
            {' ← '}
            <bdi>{show(entry.after?.[key])}</bdi>
          </li>
        ))}
        {keys.length > 4 ? (
          <li className="text-muted-foreground">
            و{keys.length - 4} حقول تانية
          </li>
        ) : null}
      </ul>
    );
  }

  const row = entry.action === 'delete' ? entry.before : entry.after;
  const name =
    row?.name_ar ??
    row?.name ??
    row?.store_name ??
    row?.title ??
    row?.code ??
    null;

  return (
    <span className="text-[12px]" dir="auto">
      {name ? show(name) : `${Object.keys(row ?? {}).length} حقل`}
    </span>
  );
}

export function AuditScreen({
  entries,
  todayCount,
}: {
  entries: AuditEntry[];
  todayCount: number;
}) {
  const [q, setQ] = useState('');
  const [table, setTable] = useState('');

  const tables = useMemo(
    () => [...new Set(entries.map((e) => e.tableName))].sort(),
    [entries],
  );

  const visible = useMemo(() => {
    const query = q.trim().toLowerCase();
    return entries.filter((e) => {
      if (table && e.tableName !== table) return false;
      if (!query) return true;
      const hay =
        `${e.actorName} ${TABLE_LABELS[e.tableName] ?? e.tableName} ${e.rowId ?? ''}`.toLowerCase();
      return hay.includes(query);
    });
  }, [entries, q, table]);

  const adminCount = entries.filter((e) => e.actorKind === 'admin').length;
  const merchantCount = entries.filter(
    (e) => e.actorKind === 'merchant',
  ).length;

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="سجل العمليات"
        description="كل إضافة أو تعديل أو حذف في البيانات المهمة، باسم اللي عمله ووقته وقيمه قبل وبعد. السجل ده محدش يقدر يعدّله أو يمسح منه."
        stats={[
          {
            label: 'عمليات النهارده',
            value: todayCount,
            icon: <CalendarClock className="size-3.5" />,
          },
          {
            label: 'من فريق الإدارة',
            value: adminCount,
            icon: <ShieldCheck className="size-3.5" />,
            hint: `من آخر ${entries.length}`,
          },
          {
            label: 'من التجار',
            value: merchantCount,
            icon: <Store className="size-3.5" />,
            hint: `من آخر ${entries.length}`,
          },
        ]}
      />

      <div className="by-list-tools">
        <div className="by-fbar" style={{ paddingTop: 0 }}>
          <label className="by-wsearch">
            <Search aria-hidden />
            <input
              value={q}
              placeholder="اسم الشخص أو القسم أو رقم السجل"
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <select
            className="by-fchip"
            aria-label="القسم"
            value={table}
            onChange={(e) => setTable(e.target.value)}
          >
            <option value="">كل الأقسام</option>
            {tables.map((t) => (
              <option key={t} value={t}>
                {TABLE_LABELS[t] ?? t}
              </option>
            ))}
          </select>
          <span className="by-fbar__count">
            <span className="num">{visible.length}</span> عملية
          </span>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="border-border rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          {entries.length === 0
            ? 'لسه مفيش عمليات متسجلة.'
            : 'مفيش عمليات مطابقة للبحث.'}
        </div>
      ) : (
        <div className="border-border overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="bg-[#F8F7FC] hover:bg-[#F8F7FC]">
                <TableHead className="text-right font-bold">الوقت</TableHead>
                <TableHead className="text-right font-bold">مين</TableHead>
                <TableHead className="text-right font-bold">العملية</TableHead>
                <TableHead className="text-right font-bold">القسم</TableHead>
                <TableHead className="text-right font-bold">التفاصيل</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell
                    className="whitespace-nowrap text-[12.5px]"
                    data-numeric
                  >
                    {new Date(entry.at).toLocaleString('ar-EG', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </TableCell>
                  <TableCell>
                    <div className="font-bold" dir="auto">
                      {entry.actorName}
                    </div>
                    <div className="text-muted-foreground text-[11.5px]">
                      {KIND_LABELS[entry.actorKind]}
                    </div>
                  </TableCell>
                  <TableCell>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[12px] font-bold ${ACTION_COLORS[entry.action]}`}
                    >
                      {ACTION_LABELS[entry.action]}
                    </span>
                  </TableCell>
                  <TableCell className="text-[13px]">
                    {TABLE_LABELS[entry.tableName] ?? entry.tableName}
                    {entry.rowId ? (
                      <div
                        className="num text-muted-foreground text-[11px]"
                        title={entry.rowId}
                        data-numeric
                      >
                        {entry.rowId.length > 12
                          ? `${entry.rowId.slice(0, 8)}…`
                          : entry.rowId}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-w-[420px]">
                    <Changes entry={entry} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
