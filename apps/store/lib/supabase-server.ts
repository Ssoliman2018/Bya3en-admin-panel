import { cookies, headers } from 'next/headers';

import { createServerClient } from '@supabase/ssr';

import type { Database } from '@kit/supabase/database';

import { supabaseEnv } from './env';

/**
 * Supabase for server code, as the visitor: their session cookies, and their network address and browser
 * passed on so a link click is recorded with the visitor's, not the server's (fraud checks use them).
 */
export async function getSupabase() {
  const { url, anonKey } = supabaseEnv();
  const store = await cookies();
  const incoming = await headers();

  const ip = (
    incoming.get('x-forwarded-for') ??
    incoming.get('x-real-ip') ??
    ''
  )
    .split(',')[0]
    ?.trim();
  const ua = incoming.get('user-agent');
  const forward: Record<string, string> = {};
  if (ip) forward['x-forwarded-for'] = ip;
  if (ua) forward['user-agent'] = ua;

  return createServerClient<Database>(url, anonKey, {
    global: { headers: forward },
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(list) {
        try {
          list.forEach(({ name, value, options }) =>
            store.set(name, value, options),
          );
        } catch {
          // Called while rendering a page: the proxy refreshes the session instead.
        }
      },
    },
  });
}
