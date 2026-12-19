import { connection } from 'next/server';

import { PageBody } from '@kit/ui/page';

import { AuditScreen } from './_components/audit-screen';
import { countTodayInCairo, loadAuditLog } from './_lib/server/audit.loader';

export const metadata = { title: 'سجل العمليات' };

export default async function AuditPage() {
  await connection();
  const entries = await loadAuditLog();

  const todayCount = countTodayInCairo(entries);

  return (
    <PageBody className="gap-0 pt-0">
      <AuditScreen entries={entries} todayCount={todayCount} />
    </PageBody>
  );
}
