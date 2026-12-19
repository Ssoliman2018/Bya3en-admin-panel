import Link from 'next/link';
import { connection } from 'next/server';

import { ArrowRight } from 'lucide-react';
import { PageBody } from '@kit/ui/page';

import pathsConfig from '~/config/paths.config';

import { AdminPageHeader } from '../../_components/admin-page-header';
import { monthEnd, monthLabel, type PnlChannel, PNL_ROW } from '../_lib/pnl';
import { loadPnlDetail } from '../_lib/server/finance.loader';

export const metadata = { title: 'تفاصيل رقم' };

const CHANNEL_AR: Record<PnlChannel, string> = {
  direct: 'مباشر',
  link: 'عن طريق بيّاع',
  none: 'مش طلب',
};

function money(n: number) {
  return n.toLocaleString('en-EG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function refHref(type: string, id: string) {
  if (type === 'order') return `${pathsConfig.app.orders}/${id}`;
  if (type === 'expense') return `${pathsConfig.app.finance}?tab=expenses`;
  if (type === 'subscription_payment') return pathsConfig.app.subscriptions;
  return `${pathsConfig.app.finance}?tab=tx`;
}

export default async function BreakdownPage({
  searchParams,
}: {
  searchParams: Promise<{ row?: string; m?: string; channel?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const row = PNL_ROW.get(params.row ?? '');
  const month = /^\d{4}-\d{2}$/.test(params.m ?? '') ? `${params.m}-01` : null;
  const channel = (['direct', 'link', 'none'] as const).find(
    (c) => c === params.channel,
  );
  const back = (
    <Link
      href={`${pathsConfig.app.finance}${month ? `?m=${month.slice(0, 7)}` : ''}`}
      className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#7A00FF]"
    >
      <ArrowRight className="size-4" />
      رجوع للمالية
    </Link>
  );

  if (!row || !month) {
    return (
      <PageBody className="gap-4 pt-0">
        <AdminPageHeader title="تفاصيل رقم" />
        {back}
        <div className="by-note">الرابط ناقص أو غلط.</div>
      </PageBody>
    );
  }

  const rows = await loadPnlDetail(month, monthEnd(month), row.lines, channel);
  if (!rows) {
    return (
      <PageBody className="gap-4 pt-0">
        <AdminPageHeader title={row.label} />
        {back}
        <div className="by-note">مش مسموحلك تشوفي الأرقام دي.</div>
      </PageBody>
    );
  }

  const total = rows.reduce((s, r) => s + r.amount, 0);
  const sign = row.kind === 'cost' ? -1 : 1;

  return (
    <PageBody className="gap-4 pt-0">
      <AdminPageHeader
        title={row.label}
        description={`${monthLabel(month)}${channel ? ` · ${CHANNEL_AR[channel]}` : ''}`}
        stats={[
          {
            label: row.count ? 'العدد' : 'الإجمالي',
            value: row.count ? String(total) : money(sign * total),
          },
          { label: row.count ? 'طلبات' : 'مصادر', value: rows.length },
        ]}
      />
      {back}
      {row.hint ? <div className="by-note !my-0">{row.hint}</div> : null}

      {rows.length === 0 ? (
        <div className="text-muted-foreground rounded-xl border border-dashed border-[#E2E0EE] p-8 text-center text-sm">
          مفيش حاجة ورا الرقم ده في الشهر ده.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E2E0EE] bg-white">
          <table className="w-full text-[13px]">
            <thead className="bg-[#F8F7FC]">
              <tr>
                <th className="p-2 text-right">المصدر</th>
                <th className="p-2 text-right">البيان</th>
                <th className="p-2 text-right">النوع</th>
                <th className="p-2 text-right">اليوم</th>
                <th className="p-2 text-right">القيود</th>
                <th className="p-2 text-right">
                  {row.count ? 'العدد' : 'المبلغ'}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={`${r.ref_type}-${r.ref_id}`}
                  className="border-t border-[#E2E0EE]"
                >
                  <td className="p-2 font-bold" data-numeric>
                    <Link
                      href={refHref(r.ref_type, r.ref_id)}
                      className="hover:text-[#7A00FF]"
                    >
                      {r.ref_code}
                    </Link>
                  </td>
                  <td className="p-2">{r.label ?? '—'}</td>
                  <td className="p-2">
                    <span className="by-st violet">
                      {CHANNEL_AR[r.channel]}
                    </span>
                  </td>
                  <td className="p-2" data-numeric>
                    {new Date(`${r.first_date}T00:00:00`).toLocaleDateString(
                      'ar-EG',
                    )}
                  </td>
                  <td
                    className="text-muted-foreground p-2 text-[11.5px]"
                    data-numeric
                  >
                    {r.entries}
                  </td>
                  <td
                    className={`p-2 font-bold ${sign * r.amount < 0 ? 'text-[#B3261E]' : ''}`}
                    data-numeric
                  >
                    {row.count ? r.amount : money(sign * r.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#E2E0EE] bg-[#F8F7FC] font-extrabold">
                <td className="p-2" colSpan={5}>
                  الإجمالي
                </td>
                <td className="p-2" data-numeric>
                  {row.count ? total : money(sign * total)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="text-muted-foreground text-[11.5px]">
        كل سطر هو نصيب الطلب (أو المصروف أو الاشتراك) من الرقم ده، محسوب من قيود
        الدفتر في الشهر: التسليم والمرتجع وإلغاء العمولة.
      </p>
    </PageBody>
  );
}
