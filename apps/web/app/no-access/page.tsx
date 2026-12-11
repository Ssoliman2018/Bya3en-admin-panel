import { AuthLayoutShell } from '@kit/auth/shared';
import { Heading } from '@kit/ui/heading';

import { AppLogo } from '~/components/app-logo';

import { SignOutButton } from './_components/sign-out-button';

export const metadata = {
  title: 'لا توجد صلاحية',
};

/**
 * Where the proxy sends a signed-in account that is not an active member of
 * the Bayya3een team. Customers, sellers and merchants all land here if they
 * try the admin panel.
 */
function NoAccessPage() {
  return (
    <AuthLayoutShell Logo={AppLogo}>
      <div className={'flex flex-col items-center gap-3 text-center'}>
        <Heading level={3} className={'tracking-tight'}>
          الحساب ده مالوش صلاحية على لوحة الإدارة
        </Heading>

        <p className={'text-muted-foreground max-w-sm text-sm'}>
          لوحة الإدارة لفريق بياعين بس. لو إنت من الفريق، اطلب من الـ Super
          Admin يضيف حسابك.
        </p>
      </div>

      <SignOutButton />
    </AuthLayoutShell>
  );
}

export default NoAccessPage;
