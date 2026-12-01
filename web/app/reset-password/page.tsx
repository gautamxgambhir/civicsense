'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getSupabase } from '@/lib/supabase/browser';
import { AuthShell, authErrorMessage } from '@/components/auth/AuthShell';
import { Field, Spinner } from '@/components/ui/primitives';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // The recovery link (via /auth/callback) establishes a session before landing here.
    getSupabase().auth.getUser().then(({ data }) => setReady(Boolean(data.user)));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) return setError('Use at least 8 characters with letters and numbers.');
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    const { error } = await getSupabase().auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(authErrorMessage(error.message));
    router.replace('/?password=updated');
  }

  if (ready === null) return <AuthShell title="Reset password"><Spinner /></AuthShell>;
  if (!ready) {
    return (
      <AuthShell title="Link expired" footer={<Link href="/forgot-password" className="text-civic-400">Request a new link</Link>}>
        <p className="text-sm text-text-secondary">This password reset link is invalid or has expired.</p>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Choose a new password">
      <form onSubmit={submit} className="space-y-4">
        <Field label="New password" htmlFor="pw"><input id="pw" type="password" autoComplete="new-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Field label="Confirm password" htmlFor="pw2"><input id="pw2" type="password" autoComplete="new-password" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy && <Spinner />} Update password</button>
      </form>
    </AuthShell>
  );
}
