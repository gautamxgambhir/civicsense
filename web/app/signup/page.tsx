'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { MailCheck } from 'lucide-react';
import { getSupabase } from '@/lib/supabase/browser';
import { AuthShell, authErrorMessage, safeNext } from '@/components/auth/AuthShell';
import { GoogleButton } from '@/components/auth/GoogleButton';
import { Field, Spinner } from '@/components/ui/primitives';

function SignupForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const weak = password.length > 0 && (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Enter your name (it can be a nickname).');
    if (weak) return setError('Use at least 8 characters with letters and numbers.');
    setBusy(true);
    setError(null);
    const { data, error } = await getSupabase().auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { display_name: name.trim(), home_city: city.trim() || null },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
    setBusy(false);
    if (error) return setError(authErrorMessage(error.message));
    // Supabase returns a user with no identities when the email already exists (without leaking it)
    if (data.user && data.user.identities?.length === 0) return setError('An account with this email already exists. Try signing in.');
    if (data.session) {
      router.replace(next);
      router.refresh();
    } else {
      setSent(true);
    }
  }

  if (sent) {
    return (
      <AuthShell title="Check your email" footer={<Link href="/login" className="text-civic-400">Back to sign in</Link>}>
        <div className="flex gap-3 text-sm text-text-secondary">
          <MailCheck className="w-5 h-5 text-civic-400 flex-shrink-0" aria-hidden />
          <p>We sent a confirmation link to <span className="text-text-primary">{email}</span>. Open it to activate your account. It may take a minute; check your spam folder too.</p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Create your account" subtitle="One account to report, support and follow civic issues."
      footer={<>Already have an account? <Link href={`/login${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`} className="text-civic-400 hover:text-civic-300 font-medium">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Name" htmlFor="name" hint="Shown on your public reports unless you post anonymously">
          <input id="name" autoComplete="name" maxLength={60} className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Email" htmlFor="email">
          <input id="email" type="email" autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" htmlFor="password" error={weak ? 'At least 8 characters, with letters and numbers' : null}>
          <input id="password" type="password" autoComplete="new-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="City (optional)" htmlFor="city">
          <input id="city" autoComplete="address-level2" maxLength={60} className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Pune" />
        </Field>
        {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
        <button className="btn-primary w-full" disabled={busy || !email || !password}>{busy && <Spinner />} Create account</button>
        <GoogleButton next={next} label="Sign up with Google" />
        <p className="text-[12px] text-text-muted">By joining you agree to post genuine civic issues and respect others. See our <Link href="/privacy" className="underline">privacy notes</Link>.</p>
      </form>
    </AuthShell>
  );
}

export default function SignupPage() {
  return <Suspense><SignupForm /></Suspense>;
}
