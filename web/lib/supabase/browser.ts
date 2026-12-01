'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AUTH_COOKIE_NAME, SUPABASE_ANON_KEY, browserSupabaseUrl } from '@/lib/env';

let client: SupabaseClient | null = null;

/** Singleton browser client. Uses the anon key; RLS enforces access. */
export function getSupabase(): SupabaseClient {
  if (!client) {
    client = createBrowserClient(browserSupabaseUrl(), SUPABASE_ANON_KEY, {
      cookieOptions: { name: AUTH_COOKIE_NAME, sameSite: 'lax', path: '/' },
    });
  }
  return client;
}
