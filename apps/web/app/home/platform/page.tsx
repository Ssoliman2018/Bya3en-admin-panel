import { connection } from 'next/server';

import { PageBody } from '@kit/ui/page';

import { PlatformScreen } from './_components/platform-screen';
import { loadPlatformSettings } from './_lib/server/platform.loader';

export const metadata = { title: 'إعدادات المنصة' };

export default async function PlatformSettingsPage() {
  await connection();
  const data = await loadPlatformSettings();

  return (
    <PageBody className="gap-0 pt-0">
      <PlatformScreen data={data} />
    </PageBody>
  );
}
