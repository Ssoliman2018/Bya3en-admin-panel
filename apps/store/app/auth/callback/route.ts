import { NextResponse, type NextRequest } from 'next/server';

import { getSupabase } from '~/lib/supabase-server';

/** The email confirmation link lands here: start the session and go back to where the buyer was. */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const nextParam = url.searchParams.get('next') ?? '/';
  const next =
    nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/';

  if (code) {
    const supabase = await getSupabase();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(next, request.url));
    }
  }
  return NextResponse.redirect(
    new URL(`/auth?error=link&next=${encodeURIComponent(next)}`, request.url),
  );
}
