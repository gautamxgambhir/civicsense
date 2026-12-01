'use client';

import { useState } from 'react';
import Link from 'next/link';
import { getSupabase } from '@/lib/supabase/browser';
import { AuthShell, authErrorMessage } from '@/components/auth/AuthShell';
import { Field, Spinner } from '@/components/ui/primitives';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setBusy(false);
    if (error && !/not found/i.test(error.message)) return setError(authErrorMessage(error.message));
    setSent(true); // same response whether or not the account exists
  }

  return (
    <AuthShell title="Reset your password" subtitle="We’ll email you a link to choose a new password." footer={<Link href="/login" className="text-civic-400">Back to sign in</Link>}>
      {sent ? (
        <p className="text-sm text-text-secondary">If an account exists for <span className="text-text-primary">{email}</span>, a reset link is on its way.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email" htmlFor="email">
            <input id="email" type="email" autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
          <button className="btn-primary w-full" disabled={busy || !email}>{busy && <Spinner />} Send reset link</button>
        </form>
      )}
    </AuthShell>
  );
}
