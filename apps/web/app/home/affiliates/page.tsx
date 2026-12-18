import { connection } from 'next/server';

import { PageBody } from '@kit/ui/page';

import { AffiliatesScreen } from './_components/affiliates-screen';
import type { AffiliateFilter } from './_lib/affiliates.constants';
import {
  countAffiliates,
  filterAffiliates,
  loadAffiliates,
  loadHeldOrders,
  loadWithdrawalPermissions,
  loadWithdrawals,
} from './_lib/server/affiliates.loader';

export const metadata = { title: 'البيّاعين' };

const FILTERS: AffiliateFilter[] = [
  'all',
  'pending',
  'flagged',
  'review',
  'suspended',
  'wd',
];

export default async function AffiliatesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const filter = (
    FILTERS.includes(params.tab as AffiliateFilter) ? params.tab : 'all'
  ) as AffiliateFilter;

  const [affiliates, withdrawals, held, permissions] = await Promise.all([
    loadAffiliates(),
    loadWithdrawals(),
    loadHeldOrders(),
    loadWithdrawalPermissions(),
  ]);
  const counts = countAffiliates(affiliates, withdrawals, held);

  return (
    <PageBody className="gap-0 pt-0">
      <AffiliatesScreen
        filter={filter}
        affiliates={filterAffiliates(affiliates, filter)}
        withdrawals={withdrawals}
        held={held}
        permissions={permissions}
        counts={counts}
      />
    </PageBody>
  );
}
