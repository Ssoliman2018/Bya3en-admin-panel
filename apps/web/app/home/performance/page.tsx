import { connection } from 'next/server';

import { LineChart, Package, TrendingUp, Wallet } from 'lucide-react';
import { PageBody } from '@kit/ui/page';

import { AdminPageHeader } from '../_components/admin-page-header';
import {
  ChannelSplit,
  MonthPicker,
  PnlTable,
} from '../finance/_components/pnl-views';
import {
  cairoToday,
  monthEnd,
  monthLabel,
  monthStart,
  value,
} from '../finance/_lib/pnl';
import { loadPnl } from '../finance/_lib/server/finance.loader';
import pathsConfig from '~/config/paths.config';

export const metadata = { title: 'أداء المشروع' };

function fmtK(n: number) {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return Math.round(n).toLocaleString('en-EG');
}

function pct(part: number, whole: number) {
  return whole ? `${((part / whole) * 100).toFixed(1)}%` : '—';
}

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const current = monthStart(cairoToday());
  const months = Array.from({ length: 6 }, (_, i) =>
    monthStart(current, i - 5),
  );
  const picked = `${params.m ?? ''}-01`;
  const month = months.includes(picked) ? picked : current;
  const points = await loadPnl(months[0]!, monthEnd(current));

  if (!points) {
    return (
      <PageBody className="gap-4 pt-0">
        <AdminPageHeader title="أداء المشروع" description="" />
        <div className="by-note">مش مسموحلك تشوفي أرقام الأداء.</div>
      </PageBody>
    );
  }

  const v = (key: string, channel?: 'direct' | 'link') =>
    value(points, key, month, channel);
  const orders = v('orders');
  const kpis: Array<[string, string, string]> = [
    [
      'متوسط قيمة الطلب',
      orders ? fmtK(v('gmv') / orders) : '—',
      'المبيعات المسلّمة ÷ عدد الطلبات',
    ],
    [
      'طلبات البيّاعين',
      pct(v('orders', 'link'), orders),
      'من الطلبات اللي اتسلّمت',
    ],
    ['نسبة المرتجعات', pct(v('returns'), v('gmv')), 'من المبيعات المسلّمة'],
    [
      'هامش مجمل الربح',
      pct(v('gross_profit'), v('net_revenue')),
      'من صافي الإيراد',
    ],
    [
      'هامش صافي الربح',
      pct(v('net_profit'), v('net_revenue')),
      'من صافي الإيراد',
    ],
    [
      'العمولات من المبيعات',
      pct(v('commission'), v('gmv', 'link')),
      'من مبيعات طلبات البيّاعين',
    ],
  ];

  return (
    <PageBody className="gap-4 pt-0">
      <AdminPageHeader
        title="أداء المشروع"
        description="المبيعات ← الإيراد ← مجمل الربح ← صافي الربح · من الدفتر"
        stats={[
          {
            label: 'مبيعات مسلّمة',
            value: fmtK(v('gmv')),
            icon: <TrendingUp className="size-3.5" />,
            hint: monthLabel(month),
          },
          {
            label: 'صافي الإيراد',
            value: fmtK(v('net_revenue')),
            icon: <LineChart className="size-3.5" />,
          },
          {
            label: 'صافي الربح',
            value: fmtK(v('net_profit')),
            icon: <Wallet className="size-3.5" />,
          },
          {
            label: 'طلبات اتسلّمت',
            value: orders,
            icon: <Package className="size-3.5" />,
          },
        ]}
      />

      <MonthPicker
        months={months}
        month={month}
        href={(m) => `${pathsConfig.app.performance}?m=${m.slice(0, 7)}`}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {kpis.map(([label, text, hint]) => (
          <div key={label} className="by-card">
            <div className="text-muted-foreground text-xs font-semibold">
              {label}
            </div>
            <div className="mt-1 text-[22px] font-extrabold" data-numeric>
              {text}
            </div>
            <div className="text-muted-foreground mt-1 text-[11.5px]">
              {hint}
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="by-card space-y-2">
          <h2 className="text-[15px] font-bold">
            مباشر ولا عن طريق بيّاع · {monthLabel(month)}
          </h2>
          <ChannelSplit points={points} month={month} />
        </section>
        <section className="by-card space-y-2">
          <h2 className="text-[15px] font-bold">آخر 6 شهور</h2>
          <PnlTable points={points} months={months} />
        </section>
      </div>
    </PageBody>
  );
}
