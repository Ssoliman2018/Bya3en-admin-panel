import Link from 'next/link';
import { connection } from 'next/server';

import { ArrowRight, Lock } from 'lucide-react';
import { PageBody } from '@kit/ui/page';

import pathsConfig from '~/config/paths.config';

import { Checklist } from '../_components/close-tab';
import { KIND_AR } from '../_components/ledger-tab';
import { ChannelSplit, PnlStatement } from '../_components/pnl-views';
import { PrintButton } from '../_components/print-button';
import {
  cairoToday,
  monthEnd,
  monthLabel,
  monthStart,
  value,
} from '../_lib/pnl';
import { loadMonthReport } from '../_lib/server/finance.loader';
import { EXPORTS } from '../_lib/finance.constants';

export const metadata = { title: 'التقرير المالي الشهري' };

function money(n: number) {
  return n.toLocaleString('en-EG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function closedAt(iso: string) {
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'Africa/Cairo',
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date(iso));
}

const BALANCE_ROWS = [
  'cash_instapay',
  'cash_wallet',
  'inventory',
  'customer_deposits',
  'refunds_payable',
  'merchant_payable',
  'affiliate_payable',
];

const ACCOUNT_AR: Record<string, string> = {
  instapay: 'إنستاباي',
  wallet: 'المحفظة',
};

/** Only the report is printed: the panel around it is hidden on paper. */
const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 12mm; }
  body * { visibility: hidden !important; }
  [data-print-root], [data-print-root] * { visibility: visible !important; }
  [data-print-root] { position: absolute; inset: 0 auto auto 0; width: 100%; }
  [data-no-print] { display: none !important; }
  [data-print-root] a { text-decoration: none !important; color: inherit !important; }
  [data-print-root] section { break-inside: avoid; }
}
`;

export default async function MonthReportPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const current = monthStart(cairoToday());
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.m ?? '')
    ? `${params.m}-01`
    : current;
  const to = monthEnd(month);
  const report = await loadMonthReport(month, to);

  if (!report) {
    return (
      <PageBody className="gap-4 pt-4">
        <div className="by-note">مش مسموحلك تشوفي التقرير المالي.</div>
      </PageBody>
    );
  }

  const v = (key: string) => value(report.points, key, month);
  const summary: Array<[string, number, string?]> = [
    ['مبيعات مسلّمة', v('gmv'), 'مش إيراد'],
    ['صافي الإيراد', v('net_revenue')],
    ['مجمل الربح', v('gross_profit')],
    ['المصاريف', v('opex')],
    ['صافي الربح', v('net_profit')],
    ['طلبات اتسلّمت', v('orders')],
  ];
  const balances = BALANCE_ROWS.map((code) =>
    report.balances.find((b) => b.account === code),
  ).filter((b): b is NonNullable<typeof b> => Boolean(b));
  const generated = new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'Africa/Cairo',
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date(report.generatedAt));

  return (
    <PageBody className="gap-4 pt-4">
      <style>{PRINT_CSS}</style>

      <div
        data-no-print
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <Link
          href={`${pathsConfig.app.finance}?m=${month.slice(0, 7)}`}
          className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#7A00FF]"
        >
          <ArrowRight className="size-4" />
          رجوع للمالية
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {Object.entries(EXPORTS).map(([kind, label]) => (
            <a
              key={kind}
              href={`${pathsConfig.app.finance}/export/${kind}?m=${month.slice(0, 7)}`}
              className="rounded-lg border border-[#E2E0EE] bg-white px-2.5 py-1.5 text-[12px] font-semibold hover:bg-[#F8F7FC]"
            >
              {label} CSV
            </a>
          ))}
          <PrintButton />
        </div>
      </div>

      <article
        data-print-root
        className="space-y-5 rounded-xl border border-[#E2E0EE] bg-white p-6 text-[#0B0F2E]"
      >
        <header className="flex flex-wrap items-end justify-between gap-2 border-b border-[#E2E0EE] pb-3">
          <div>
            <div className="text-[12px] font-semibold text-[#7A00FF]">
              بياعين · Bayya3een
            </div>
            <h1 className="text-[22px] font-extrabold">
              التقرير المالي · {monthLabel(month)}
            </h1>
            <div className="text-muted-foreground text-[12px]" data-numeric>
              من {month} لـ {to}
              {month === current
                ? ' · الشهر لسه ما خلصش'
                : report.close
                  ? ''
                  : ' · الشهر لسه مفتوح، الأرقام ممكن تتغيّر'}
            </div>
          </div>
          <div className="text-muted-foreground text-left text-[11.5px]">
            <div>اتعمل: {generated}</div>
            {report.preparedBy ? <div>بواسطة: {report.preparedBy}</div> : null}
          </div>
        </header>

        {report.close ? (
          <section className="flex items-start gap-2 rounded-lg border border-[#BFE3CC] bg-[#EEF8F1] p-3 text-[12.5px]">
            <Lock className="mt-0.5 size-4 shrink-0 text-[#0A6B37]" />
            <div>
              <div className="font-extrabold text-[#0A6B37]">
                الشهر مقفول · تقرير القفل
              </div>
              <div>
                اتقفل {closedAt(report.close.closed_at)}
                {report.close.closed_by_name
                  ? ` بواسطة ${report.close.closed_by_name}`
                  : ''}
                . مفيش قيود تتسجّل بتاريخه، والأرقام دي نهائية.
              </div>
              {report.close.note ? (
                <div>ملاحظة القفل: {report.close.note}</div>
              ) : null}
            </div>
          </section>
        ) : null}

        <section className="grid grid-cols-3 gap-2">
          {summary.map(([label, amount, hint]) => (
            <div key={label} className="rounded-lg border border-[#E2E0EE] p-3">
              <div className="text-muted-foreground text-[11.5px] font-semibold">
                {label}
                {hint ? ` · ${hint}` : ''}
              </div>
              <div
                className={`text-[18px] font-extrabold ${label === 'صافي الربح' && amount < 0 ? 'text-[#B3261E]' : ''}`}
                data-numeric
              >
                {label === 'طلبات اتسلّمت' ? amount : money(amount)}
              </div>
            </div>
          ))}
        </section>

        <section className="space-y-2">
          <h2 className="text-[15px] font-extrabold">الأرباح والخسائر</h2>
          <PnlStatement points={report.points} month={month} />
        </section>

        <section className="space-y-2">
          <h2 className="text-[15px] font-extrabold">
            طلبات مباشرة وطلبات البيّاعين
          </h2>
          <ChannelSplit points={report.points} month={month} />
        </section>

        <div className="grid gap-5 md:grid-cols-2 print:grid-cols-2">
          <section className="space-y-2">
            <h2 className="text-[15px] font-extrabold">الأرصدة في آخر الشهر</h2>
            <table className="w-full text-[12.5px]">
              <tbody>
                {balances.map((b) => (
                  <tr key={b.account} className="border-b border-[#E2E0EE]">
                    <td className="py-1.5">{b.name_ar}</td>
                    <td className="py-1.5 text-left font-bold" data-numeric>
                      {money(b.balance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {balances.some(
              (b) => b.account === 'inventory' && b.balance < 0,
            ) ? (
              <p className="text-[11.5px] text-[#9A5B00]">
                المخزون بالسالب لأن بضاعة أول المدة لسه ما اتسجّلتش كمصروف
                &laquo;شراء بضاعة لمنتجات بياعين&raquo;.
              </p>
            ) : null}
          </section>

          <section className="space-y-2">
            <h2 className="text-[15px] font-extrabold">
              الفلوس اللي دخلت وخرجت
            </h2>
            {report.cash.length ? (
              <table className="w-full text-[12.5px]">
                <tbody>
                  {report.cash.map((c) => (
                    <tr key={c.kind} className="border-b border-[#E2E0EE]">
                      <td className="py-1.5">
                        {KIND_AR[c.kind]?.label ?? c.kind}
                        <span className="text-muted-foreground">
                          {' '}
                          · {c.count}
                        </span>
                      </td>
                      <td
                        className={`py-1.5 text-left font-bold ${c.amount < 0 ? 'text-[#B3261E]' : 'text-[#0A6B37]'}`}
                        data-numeric
                      >
                        {c.amount > 0 ? '+' : ''}
                        {money(c.amount)}
                      </td>
                    </tr>
                  ))}
                  <tr className="font-extrabold">
                    <td className="py-1.5">الصافي</td>
                    <td className="py-1.5 text-left" data-numeric>
                      {money(report.cash.reduce((s, c) => s + c.amount, 0))}
                    </td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <p className="text-muted-foreground text-[12.5px]">
                مفيش حركة فلوس في الشهر ده.
              </p>
            )}
          </section>
        </div>

        {report.close ? (
          <section className="space-y-2">
            <h2 className="text-[15px] font-extrabold">
              قائمة المراجعة وقت القفل
            </h2>
            <Checklist items={report.close.checklist} />
          </section>
        ) : (
          <section className="space-y-1">
            <h2 className="text-[15px] font-extrabold">
              المطابقة مع كشوف الحساب
            </h2>
            {report.statements.length === 0 ? (
              <p className="text-[12.5px] font-semibold text-[#B3261E]">
                مفيش كشوف حساب اترفعت للشهر ده.
              </p>
            ) : (
              <p className="text-[12.5px]">
                الكشوف:{' '}
                {report.statements
                  .map(
                    (s) =>
                      `${s.code} ${ACCOUNT_AR[s.account] ?? s.account} (${s.date_from} ← ${s.date_to})`,
                  )
                  .join(' · ')}
              </p>
            )}
            {report.statements.length === 0 ? (
              <p className="text-[12.5px] font-bold text-[#B3261E]">
                حركات الشهر لسه ما اتطابقتش مع البنك.
              </p>
            ) : (
              <p
                className={`text-[12.5px] font-bold ${report.openDifferences ? 'text-[#B3261E]' : 'text-[#0A6B37]'}`}
              >
                {report.openDifferences
                  ? `فيه ${report.openDifferences} فرق مفتوح من غير مطابقة ولا شرح.`
                  : 'كل الحركات متطابقة أو مشروحة.'}
              </p>
            )}
          </section>
        )}

        <footer className="grid grid-cols-2 gap-8 border-t border-[#E2E0EE] pt-6 text-[12.5px]">
          <div>
            أعدّه: ____________________
            <div className="text-muted-foreground mt-1">التوقيع والتاريخ</div>
          </div>
          <div>
            راجعه واعتمده: ____________________
            <div className="text-muted-foreground mt-1">التوقيع والتاريخ</div>
          </div>
        </footer>
      </article>
    </PageBody>
  );
}
