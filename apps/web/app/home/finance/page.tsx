import { connection } from 'next/server';

import { PageBody } from '@kit/ui/page';

import { FinanceScreen, type FinanceTab } from './_components/finance-screen';
import {
  loadExpenses,
  loadFinanceBundle,
  loadMonthClose,
  loadPnl,
  loadRecon,
} from './_lib/server/finance.loader';
import { cairoToday, monthEnd, monthStart } from './_lib/pnl';

export const metadata = { title: 'المالية' };

const TABS: FinanceTab[] = [
  'overview',
  'settle',
  'recon',
  'tx',
  'expenses',
  'profit',
  'close',
];

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; acct?: string; m?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const tab = (
    TABS.includes(params.tab as FinanceTab) ? params.tab : 'overview'
  ) as FinanceTab;
  const account = params.acct === 'wallet' ? 'wallet' : 'instapay';
  // The last 6 months up to this one (Cairo); ?m=yyyy-mm picks one of them.
  const current = monthStart(cairoToday());
  const months = Array.from({ length: 6 }, (_, i) =>
    monthStart(current, i - 5),
  );
  const picked = `${params.m ?? ''}-01`;
  // Only a month that has ended can be closed: the close tab starts on last month.
  const closable = months.slice(0, -1);
  const month =
    tab === 'close'
      ? closable.includes(picked)
        ? picked
        : closable.at(-1)!
      : months.includes(picked)
        ? picked
        : current;

  const [data, expenses, recon, close, points] = await Promise.all([
    loadFinanceBundle(),
    tab === 'expenses' ? loadExpenses() : Promise.resolve([]),
    tab === 'recon' ? loadRecon(account) : Promise.resolve(null),
    tab === 'close' ? loadMonthClose(month) : Promise.resolve(null),
    loadPnl(months[0]!, monthEnd(current)),
  ]);

  return (
    <PageBody className="gap-0 pt-0">
      <FinanceScreen
        tab={tab}
        data={data}
        expenses={expenses}
        recon={recon}
        close={close}
        pnl={points ? { points, months, month } : null}
      />
    </PageBody>
  );
}
