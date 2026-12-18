'use client';

import { createBrowserClient } from '@supabase/ssr';

import type { Database } from '@kit/supabase/database';

let client: ReturnType<typeof createBrowserClient<Database>> | null = null;

/** Supabase in the browser, sharing the session cookies with the server. */
export function getSupabaseBrowser() {
  if (!client) {
    client = createBrowserClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    );
  }
  return client;
}
