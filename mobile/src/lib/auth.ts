import * as WebBrowser from 'expo-web-browser';
import { AUTH_CALLBACK_URL, SITE_URL } from './config';
import { supabase } from './supabase';

/** Maps Supabase Auth messages to plain ones (mirrors the website's AuthShell). */
export function authErrorMessage(message: string | undefined): string {
  const m = (message ?? '').toLowerCase();
  if (m.includes('invalid login credentials')) return 'That email and password do not match. Check them and try again.';
  if (m.includes('email not confirmed')) return 'Confirm your email first. We sent you a link when you signed up.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'An account with this email already exists. Sign in instead.';
  if (m.includes('password should be') || m.includes('weak password')) return 'Choose a stronger password: at least 8 characters.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many attempts. Wait a minute and try again.';
  if (m.includes('network') || m.includes('fetch')) return 'No connection. Check your internet and try again.';
  return message || 'Something went wrong. Please try again.';
}

export async function signInWithPassword(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(authErrorMessage(error.message));
}

/** Returns true when the account still needs its email confirmed before signing in. */
export async function signUp(args: { name: string; email: string; password: string; city: string }): Promise<boolean> {
  const { data, error } = await supabase.auth.signUp({
    email: args.email.trim(),
    password: args.password,
    options: {
      data: { display_name: args.name.trim(), home_city: args.city.trim() || null },
      emailRedirectTo: `${SITE_URL}/auth/callback`,
    },
  });
  if (error) throw new Error(authErrorMessage(error.message));
  return !data.session;
}

export async function sendPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${SITE_URL}/auth/callback?next=/reset-password`,
  });
  if (error) throw new Error(authErrorMessage(error.message));
}

const exchanges = new Map<string, Promise<void>>();

/**
 * Exchanges a Google sign-in code for a session, once. The code can arrive two
 * ways at about the same time (the browser session result and the app link),
 * and a code can only be used once.
 */
export function exchangeCodeOnce(code: string): Promise<void> {
  let pending = exchanges.get(code);
  if (!pending) {
    pending = supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
      if (error) throw new Error(authErrorMessage(error.message));
    });
    exchanges.set(code, pending);
  }
  return pending;
}

/**
 * Google sign-in in a browser tab (Chrome Custom Tab). Supabase sends the result
 * to the website's /auth/callback, which hands the one-time code back to the app
 * through its civicsense:// link; the app finishes the PKCE exchange itself.
 */
export async function signInWithGoogle(): Promise<'signed-in' | 'cancelled'> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${SITE_URL}/auth/callback?app=android`, skipBrowserRedirect: true },
  });
  if (error || !data.url) throw new Error(authErrorMessage(error?.message ?? 'Google sign-in is unavailable right now.'));
  const result = await WebBrowser.openAuthSessionAsync(data.url, AUTH_CALLBACK_URL);
  if (result.type !== 'success') return 'cancelled';
  const params = new URL(result.url).searchParams;
  const code = params.get('code');
  if (!code) throw new Error(params.get('error') === 'link' ? 'Google sign-in did not finish. Try again.' : `Google sign-in failed: ${params.get('error') ?? 'unknown error'}`);
  await exchangeCodeOnce(code);
  return 'signed-in';
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}
