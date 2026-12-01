'use client';

import { useState } from 'react';
import { getSupabase } from '@/lib/supabase/browser';
import { GOOGLE_AUTH_ENABLED } from '@/lib/env';
import { Spinner } from '@/components/ui/primitives';
import { authErrorMessage } from './AuthShell';

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/**
 * Supabase Auth Google OAuth (PKCE). The provider must be enabled in the
 * Supabase dashboard; see README "Google OAuth setup". Hidden unless
 * NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true so there is never a dead button.
 */
export function GoogleButton({ next, label = 'Continue with Google' }: { next: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!GOOGLE_AUTH_ENABLED) return null;

  async function go() {
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    // On success the browser navigates away; we only get here on failure.
    if (error) {
      setError(authErrorMessage(error.message));
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="my-5 flex items-center gap-3 text-xs text-text-muted"><span className="flex-1 h-px bg-border-default" />or<span className="flex-1 h-px bg-border-default" /></div>
      <button type="button" onClick={go} disabled={busy} className="btn-outline w-full">
        {busy ? <Spinner /> : <GoogleMark />} {label}
      </button>
      {error && <p className="text-sm text-red-600 dark:text-red-400 mt-2" role="alert">{error}</p>}
    </div>
  );
}
