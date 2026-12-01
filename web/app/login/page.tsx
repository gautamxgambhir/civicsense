'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { getSupabase } from '@/lib/supabase/browser';
import { GoogleButton } from '@/components/auth/GoogleButton';
import { AuthShell, authErrorMessage, safeNext } from '@/components/auth/AuthShell';
import { Field, Spinner } from '@/components/ui/primitives';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(
    params.get('error') === 'oauth'
      ? `Google sign-in did not complete${params.get('reason') ? ` (${(params.get('reason') ?? '').replace(/[^\w .,'-]/g, '').slice(0, 80)})` : ''}. Please try again.`
      : params.get('error') ? 'That sign-in link is invalid or has expired.' : null
  );
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setError(authErrorMessage(error.message));
      setBusy(false);
      return;
    }
    router.replace(next);
    router.refresh();
  }


  return (
    <AuthShell title="Sign in" subtitle="Report issues, support your neighbours, and track fixes."
      footer={<>New to CivicSense? <Link href={`/signup${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`} className="text-civic-400 hover:text-civic-300 font-medium">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Email" htmlFor="email">
          <input id="email" type="email" autoComplete="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" htmlFor="password">
          <input id="password" type="password" autoComplete="current-password" required className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
        <button className="btn-primary w-full" disabled={busy || !email || !password}>{busy && <Spinner />} Sign in</button>
        <div className="text-right"><Link href="/forgot-password" className="text-xs text-text-muted hover:text-text-primary">Forgot password?</Link></div>
      </form>
      <GoogleButton next={next} />
    </AuthShell>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
