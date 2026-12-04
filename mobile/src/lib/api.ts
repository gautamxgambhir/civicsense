import { SITE_URL } from './config';
import { ApiError, OFFLINE_MESSAGE } from './errors';
import { accessToken } from './supabase';

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Send the signed-in user's token (default true). */
  auth?: boolean;
  timeoutMs?: number;
}

/**
 * Calls one of the website's /api routes. The app has no cookies, so the user's
 * Supabase access token goes in the Authorization header and the server checks
 * it with Supabase Auth, exactly as it checks the website's session cookie.
 * AI and routing run on the server: no secret ever ships in the app.
 */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.auth !== false) {
    const token = await accessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 60_000);
  let res: Response;
  try {
    res = await fetch(`${SITE_URL}${path}`, {
      method: options.method ?? (options.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    const timedOut = (err as Error)?.name === 'AbortError';
    throw new ApiError(timedOut ? 'The server took too long to answer. Check your connection and try again.' : OFFLINE_MESSAGE, 0, timedOut ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }

  const json = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) {
    const fallback = res.status === 401 ? 'Please sign in again.' : `Something went wrong (${res.status}). Please try again.`;
    throw new ApiError(json.error ?? fallback, res.status, json.code);
  }
  return json as T;
}
