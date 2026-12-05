'use client';

import { useSignOut } from '@kit/supabase/hooks/use-sign-out';
import { Button } from '@kit/ui/button';

import pathsConfig from '~/config/paths.config';

export function SignOutButton() {
  const signOut = useSignOut();

  return (
    <Button
      disabled={signOut.isPending}
      onClick={async () => {
        await signOut.mutateAsync();
        window.location.assign(pathsConfig.auth.signIn);
      }}
    >
      تسجيل الخروج والدخول بحساب تاني
    </Button>
  );
}
