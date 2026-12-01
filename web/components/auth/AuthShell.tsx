import { Logo } from '@/components/layout/Logo';

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-base-900 flex flex-col">
      <header className="h-14 border-b border-border-default flex items-center px-4">
        <Logo alwaysShowName />
      </header>
      <main className="flex-1 flex items-start sm:items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <h1 className="text-xl font-bold">{title}</h1>
          {subtitle && <p className="text-sm text-text-muted mt-1">{subtitle}</p>}
          <div className="mt-6">{children}</div>
          {footer && <div className="mt-6 text-sm text-text-muted">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

export function authErrorMessage(message: string | undefined): string {
  if (!message) return 'Something went wrong. Please try again.';
  if (/invalid login credentials/i.test(message)) return 'Email or password is incorrect.';
  if (/email not confirmed/i.test(message)) return 'Please confirm your email first — check your inbox for the link.';
  if (/already registered|already exists/i.test(message)) return 'An account with this email already exists. Try signing in.';
  if (/rate limit|too many/i.test(message)) return 'Too many attempts. Please wait a minute and try again.';
  if (/password should be|weak password/i.test(message)) return 'Choose a stronger password (at least 8 characters, mix letters and numbers).';
  if (/fetch|network/i.test(message)) return 'Could not reach CivicSense. Check your connection.';
  return message;
}

/** Only allow same-site relative redirects after auth. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
  return next;
}
