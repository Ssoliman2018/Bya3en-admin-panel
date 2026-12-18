import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getSupabase } from '~/lib/supabase-server';

import { AuthForm } from './auth-form';

export const metadata: Metadata = {
  title: 'سجّل دخولك',
  robots: { index: false },
};

/** Only paths inside the store, never another site. */
function safeNext(value: string | undefined) {
  return value && value.startsWith('/') && !value.startsWith('//')
    ? value
    : '/';
}

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; confirmed?: string; error?: string }>;
}) {
  const params = await searchParams;
  const next = safeNext(params.next);

  const supabase = await getSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect(next);

  return (
    <div className="auth">
      <AuthForm
        next={next}
        confirmed={params.confirmed === '1'}
        linkError={params.error === 'link'}
      />
    </div>
  );
}
