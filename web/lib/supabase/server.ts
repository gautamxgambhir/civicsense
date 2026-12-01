import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { AUTH_COOKIE_NAME, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/env';
import { serverEnv } from '@/lib/env.server';
import type { Profile } from '@/lib/types';

/** Per-request client acting as the signed-in user (RLS applies). */
export function createUserClient(): SupabaseClient {
  const cookieStore = cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookieOptions: { name: AUTH_COOKIE_NAME, sameSite: 'lax', path: '/' },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(toSet) {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: middleware refreshes the session instead.
        }
      },
    },
  });
}

/**
 * Service-role client. Bypasses RLS — only for trusted server code paths that
 * have already authenticated and authorised the caller (report creation, AI audit
 * records, authority submission records).
 */
export function createServiceClient(): SupabaseClient {
  if (!serverEnv.serviceRoleKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured');
  }
  return createClient(SUPABASE_URL, serverEnv.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export interface SessionContext {
  supabase: SupabaseClient;
  user: User | null;
  profile: Profile | null;
}

/** Verifies the session with Supabase Auth (getUser validates the JWT server-side). */
export async function getSessionContext(): Promise<SessionContext> {
  const supabase = createUserClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return { supabase, user: null, profile: null };
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', data.user.id).maybeSingle();
  return { supabase, user: data.user, profile: (profile as Profile | null) ?? null };
}
