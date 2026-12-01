/**
 * Client-safe configuration. Only NEXT_PUBLIC_* values may live here.
 * Server-only secrets are read in lib/env.server.ts.
 */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');

/**
 * When true, the browser talks to Supabase through this app's origin
 * (/supabase-proxy) instead of *.supabase.co. Needed where ISPs block
 * Supabase domains (seen in India). Realtime is not proxied; the app
 * falls back to polling for notification counts.
 */
export const SUPABASE_PROXY_ENABLED = process.env.NEXT_PUBLIC_SUPABASE_PROXY === 'true';
export const SUPABASE_PROXY_PATH = '/supabase-proxy';

/** Shared cookie/storage key so proxied browser sessions and server sessions match. */
export const AUTH_COOKIE_NAME = 'sb-civicsense-auth';

export const GOOGLE_AUTH_ENABLED = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === 'true';

export const MEDIA_BUCKET = 'report-media';

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function browserSupabaseUrl(): string {
  if (SUPABASE_PROXY_ENABLED && typeof window !== 'undefined') {
    return `${window.location.origin}${SUPABASE_PROXY_PATH}`;
  }
  return SUPABASE_URL;
}
