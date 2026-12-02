import { BrandMark, Logo } from '@/components/layout/Logo';

const STEPS = [
  { title: 'Report it', body: 'Add a photo and drop a pin. The assistant helps you describe the problem clearly.' },
  { title: 'Reach the right office', body: 'CivicSense finds the civic body responsible and prepares the complaint for its official channel.' },
  { title: 'Track it in public', body: 'Neighbours add their support, and the report stays open until you confirm the fix.' },
];

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-base-900 lg:grid lg:grid-cols-2">
      {/* Wide screens: what CivicSense does, in the order it happens */}
      <aside className="hidden lg:flex relative overflow-hidden flex-col justify-between gap-10 bg-civic-50 px-12 xl:px-16 py-10" aria-label="How CivicSense works">
        <Logo alwaysShowName />
        <div className="relative max-w-[460px]">
          <p className="text-[38px] leading-[1.08] font-bold tracking-tight text-text-primary">Report it once. Follow it until it’s fixed.</p>
          <ol className="mt-9 space-y-6">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="flex-shrink-0 w-8 h-8 rounded-full bg-civic-400 text-accent-fg flex items-center justify-center text-[14px] font-bold" aria-hidden>{i + 1}</span>
                <div className="pt-1">
                  <p className="font-semibold text-[16px] text-text-primary">{s.title}</p>
                  <p className="text-[14.5px] text-text-secondary mt-1 leading-relaxed">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <p className="relative text-[13px] text-text-muted max-w-[420px]">Evidence photos stay blurred until a viewer chooses to see them.</p>
        <BrandMark className="absolute -right-20 -bottom-20 w-[380px] h-[380px] opacity-[0.09]" />
      </aside>

      <div className="flex flex-col min-h-screen">
        <header className="lg:hidden h-16 border-b border-border-default bg-base-800 flex items-center px-5">
          <Logo alwaysShowName />
        </header>
        <main className="flex-1 flex items-start sm:items-center justify-center px-5 py-10 sm:py-14">
          <div className="w-full max-w-[400px]">
            <h1 className="text-[32px] leading-tight font-bold">{title}</h1>
            {subtitle && <p className="text-[15px] text-text-muted mt-1.5">{subtitle}</p>}
            <div className="mt-7">{children}</div>
            {footer && <div className="mt-7 text-[14px] text-text-muted">{footer}</div>}
          </div>
        </main>
      </div>
    </div>
  );
}

export function authErrorMessage(message: string | undefined): string {
  if (!message) return 'Something went wrong. Please try again.';
  if (/invalid login credentials/i.test(message)) return 'Email or password is incorrect.';
  if (/email not confirmed/i.test(message)) return 'Confirm your email first. The link is in your inbox.';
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
