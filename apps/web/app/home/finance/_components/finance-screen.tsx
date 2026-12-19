'use client';

import Link from 'next/link';

import { Landmark, Printer, Scale, Store, Wallet } from 'lucide-react';

import pathsConfig from '~/config/paths.config';

import { AdminPageHeader } from '../../_components/admin-page-header';
import type {
  ExpenseRow,
  loadFinanceBundle,
  MonthCloseData,
  ReconData,
} from '../_lib/server/finance.loader';
import { EXPORTS } from '../_lib/finance.constants';
import { monthLabel, type PnlPoint, value } from '../_lib/pnl';
import { CloseTab } from './close-tab';
import { ExpensesTab } from './expenses-tab';
import {
  ChannelSplit,
  MonthPicker,
  PnlCards,
  PnlStatement,
  PnlTable,
} from './pnl-views';
import { ReconTab } from './recon-tab';
import { LedgerTab } from './ledger-tab';
import { SettleTab } from './settle-tab';

type Bundle = Awaited<ReturnType<typeof loadFinanceBundle>>;
type Tab =
  | 'overview'
  | 'settle'
  | 'recon'
  | 'tx'
  | 'expenses'
  | 'profit'
  | 'close';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'overview', label: 'نظرة مالية' },
  { id: 'settle', label: 'تسويات التجار' },
  { id: 'recon', label: 'المطابقة' },
  { id: 'tx', label: 'دفتر الفلوس' },
  { id: 'expenses', label: 'المصاريف' },
  { id: 'profit', label: 'الربحية' },
  { id: 'close', label: 'قفل الشهور' },
];

function fmt(n: number) {
  return Math.round(n).toLocaleString('en-EG');
}

function fmtK(n: number) {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return fmt(n);
}

export function FinanceScreen({
  tab,
  data,
  expenses,
  recon,
  close,
  pnl,
}: {
  tab: Tab;
  data: Bundle;
  expenses: ExpenseRow[];
  recon: ReconData | null;
  close: MonthCloseData | null;
  pnl: { points: PnlPoint[]; months: string[]; month: string } | null;
}) {
  const href = (id: Tab) =>
    id === 'overview'
      ? pathsConfig.app.finance
      : `${pathsConfig.app.finance}?tab=${id}`;

  const month = pnl?.month ?? '';
  const netRevenue = pnl ? value(pnl.points, 'net_revenue', month) : 0;

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="المالية"
        description="مدفوعات العملاء مش إيراد المنصة · كل نوع فلوس ليه سطره"
        searchPlaceholder="دور على تسوية أو معاملة..."
        stats={[
          {
            label: 'صافي إيراد الشهر',
            value: pnl ? fmtK(netRevenue) : '—',
            icon: <Landmark className="size-3.5" />,
            hint: month ? monthLabel(month) : undefined,
          },
          {
            label: 'تسويات مستحقة',
            value: data.counts.dueSettlements,
            icon: <Store className="size-3.5" />,
          },
          {
            label: 'فروقات مطابقة',
            value: data.counts.reconDiff,
            icon: <Scale className="size-3.5" />,
          },
          {
            label: 'سحوبات معلّقة',
            value: fmtK(data.counts.pendingWdAmount),
            icon: <Wallet className="size-3.5" />,
            hint: `${data.counts.pendingWd} طلب`,
          },
        ]}
      />

      <div className="by-list-tools">
        <nav className="by-wtabs">
          {TABS.map((t) => (
            <Link
              key={t.id}
              href={href(t.id)}
              className={tab === t.id ? 'on' : undefined}
            >
              {t.label}
              {t.id === 'settle' && data.counts.dueSettlements ? (
                <span className="ct hot">{data.counts.dueSettlements}</span>
              ) : null}
              {t.id === 'recon' && data.counts.reconDiff ? (
                <span className="ct hot">{data.counts.reconDiff}</span>
              ) : null}
            </Link>
          ))}
        </nav>
      </div>

      {tab === 'overview' ? (
        pnl ? (
          <div className="space-y-4">
            <MonthPicker
              months={pnl.months}
              month={month}
              href={(m) => `${pathsConfig.app.finance}?m=${m.slice(0, 7)}`}
            />
            <div className="by-note !my-0">
              <b>مهم:</b> المبيعات المسلّمة (فلوس العملاء) مش إيراد. إيراد بياعين
              هو مبيعات منتجاتها ورسوم السوق والخدمة والشحن والاشتراكات. كل رقم
              محسوب من الدفتر، ولو دوستي عليه هتشوفي الطلبات اللي وراه.
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <Link
                href={`${pathsConfig.app.finance}/report?m=${month.slice(0, 7)}`}
                className="inline-flex items-center gap-1 rounded-lg bg-[#7A00FF] px-3 py-1.5 font-bold text-white"
              >
                <Printer className="size-3.5" />
                التقرير الشهري للطباعة
              </Link>
              <span className="text-muted-foreground font-semibold">
                تصدير CSV:
              </span>
              {Object.entries(EXPORTS).map(([kind, label]) => (
                <a
                  key={kind}
                  href={`${pathsConfig.app.finance}/export/${kind}?m=${month.slice(0, 7)}`}
                  className="rounded-lg border border-[#E2E0EE] bg-white px-2.5 py-1.5 font-semibold hover:bg-[#F8F7FC]"
                >
                  {label}
                </a>
              ))}
            </div>
            <PnlCards points={pnl.points} month={month} />
            <div className="grid gap-4 xl:grid-cols-2">
              <section className="space-y-2">
                <h3 className="text-[14px] font-extrabold">
                  الأرباح والخسائر · {monthLabel(month)}
                </h3>
                <PnlStatement points={pnl.points} month={month} />
              </section>
              <section className="space-y-2">
                <h3 className="text-[14px] font-extrabold">
                  مباشر ولا عن طريق بيّاع
                </h3>
                <ChannelSplit points={pnl.points} month={month} />
              </section>
            </div>
          </div>
        ) : null
      ) : null}

      {tab === 'settle' ? <SettleTab data={data} /> : null}

      {tab === 'recon' && recon ? (
        <ReconTab recon={recon} canEdit={data.permissions.canEdit} />
      ) : null}

      {tab === 'tx' ? <LedgerTab data={data} /> : null}

      {tab === 'expenses' ? (
        <ExpensesTab expenses={expenses} canEdit={data.permissions.canEdit} />
      ) : null}

      {tab === 'close' && close && pnl ? (
        <CloseTab
          data={close}
          months={pnl.months.slice(0, -1)}
          canEdit={data.permissions.canEdit}
          canReopen={data.permissions.canReopen}
        />
      ) : null}

      {tab === 'profit' && pnl ? (
        <div className="space-y-2">
          <p className="by-note !my-0">
            آخر {pnl.months.length} شهور من الدفتر. الشهر بيتحسب بيوم القيد:
            الطلب بيتحسب في الشهر اللي اتسلّم فيه، والمرتجع في الشهر اللي وصل
            فيه.
          </p>
          <PnlTable points={pnl.points} months={pnl.months} />
        </div>
      ) : null}
    </div>
  );
}

export type { Tab as FinanceTab };
