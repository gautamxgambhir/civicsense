'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { AlertTriangle, Loader2, RotateCcw, X } from 'lucide-react';
import { cn, initials } from '@/lib/format';
import { STATUS_META } from '@/lib/domain/status';
import { SEVERITY_META } from '@/lib/domain/severity';
import { SUBMISSION_META, SUBMISSION_TONE_CLASS } from '@/lib/domain/submission';
import type { ReportStatus, Severity, SubmissionState } from '@/lib/types';

export function StatusBadge({ status, className }: { status: ReportStatus; className?: string }) {
  const m = STATUS_META[status];
  return (
    <span className={cn('inline-flex items-center gap-1.5 h-6 text-[12px] font-semibold px-2.5 rounded-full border whitespace-nowrap', m.badge, className)} title={m.explain}>
      <span className={cn('w-1.5 h-1.5 rounded-full', m.dot)} aria-hidden />
      {m.label}
    </span>
  );
}

export function SeverityTag({ severity }: { severity: Severity }) {
  const m = SEVERITY_META[severity];
  return (
    <span className="inline-flex items-center gap-1.5" title={m.hint}>
      <span className={cn('w-1.5 h-1.5 rounded-full', m.dot)} aria-hidden />
      <span className={m.text}>{m.label}</span>
    </span>
  );
}

export function SubmissionBadge({ state, short }: { state: SubmissionState; short?: boolean }) {
  const m = SUBMISSION_META[state];
  return (
    <span className={cn('inline-flex items-center gap-1 h-6 text-[12px] font-semibold px-2.5 rounded-full border whitespace-nowrap', SUBMISSION_TONE_CLASS[m.tone])} title={m.explain}>
      {short ? m.label.replace('Awaiting your submission', 'Not yet filed') : m.label}
    </span>
  );
}

export function Avatar({ name, url, size = 36, className }: { name?: string | null; url?: string | null; size?: number; className?: string }) {
  const style = { width: size, height: size };
  if (url && /^https:\/\//.test(url)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" style={style} className={cn('rounded-full object-cover border border-border-default', className)} />;
  }
  return (
    <span style={style} className={cn('rounded-full bg-base-700 text-text-secondary flex items-center justify-center font-semibold flex-shrink-0', size < 22 ? 'text-[9px]' : size < 30 ? 'text-[11px]' : 'text-xs', className)} aria-hidden>
      {initials(name)}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('w-4 h-4 animate-spin', className)} aria-hidden />;
}

export function EmptyState({ title, body, action, icon }: { title: string; body?: string; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="card px-6 py-16 text-center">
      {icon && <div className="flex justify-center mb-3 text-text-muted">{icon}</div>}
      <h3 className="text-[16px] font-semibold text-text-primary">{title}</h3>
      {body && <p className="text-[15px] text-text-muted mt-1.5 max-w-sm mx-auto">{body}</p>}
      {action && <div className="mt-5 flex justify-center gap-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="border border-red-500/25 bg-red-500/5 rounded-lg px-4 py-4 flex items-start gap-3">
      <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 mt-0.5 flex-shrink-0" aria-hidden />
      <div className="flex-1 text-sm text-text-secondary">{message}</div>
      {onRetry && (
        <button onClick={onRetry} className="btn-outline-sm flex-shrink-0">
          <RotateCcw className="w-3.5 h-3.5" /> Retry
        </button>
      )}
    </div>
  );
}

export function FeedSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading reports">
      {Array.from({ length: count }).map((_, n) => (
        <div key={n} className="card p-6 animate-pulse space-y-3.5">
          <div className="flex items-center gap-3">
            <div className="w-[30px] h-[30px] rounded-full bg-base-700" />
            <div className="space-y-1.5 flex-1">
              <div className="h-3 bg-base-700 rounded w-40" />
              <div className="h-2 bg-base-700 rounded w-56" />
            </div>
          </div>
          <div className="h-5 bg-base-700 rounded-full w-3/4" />
          <div className="h-3 bg-base-700 rounded w-full" />
          <div className="aspect-[16/9] bg-base-700 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input,textarea,select,button')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={cn('w-full bg-base-800 border border-border-default sm:rounded-xl rounded-t-xl shadow-pop max-h-[90vh] overflow-y-auto', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border-subtle sticky top-0 bg-base-800 z-10">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <button onClick={onClose} className="w-8 h-8 -mr-1.5 flex items-center justify-center text-text-muted hover:text-text-primary hover:bg-base-750 rounded-full" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function SignInPrompt({ what, next }: { what: string; next?: string }) {
  return (
    <div className="text-sm text-text-muted">
      <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="text-civic-400 hover:text-civic-300 font-medium">Sign in</Link> to {what}.
    </div>
  );
}

export function Field({ label, hint, error, children, htmlFor, group }: { label: string; hint?: string; error?: string | null; children: React.ReactNode; htmlFor?: string; /** for button groups / composite widgets: no wrapping label */ group?: boolean }) {
  const caption = <span className="block text-[13px] font-medium text-text-primary">{label}</span>;
  const message = error ? <p className="text-xs text-red-600 dark:text-red-400" role="alert">{error}</p> : hint ? <p className="text-xs text-text-muted">{hint}</p> : null;
  // With an explicit id we use htmlFor; otherwise the label wraps the control so it is
  // still programmatically associated (and clicking the label focuses the control).
  if (group) {
    return (
      <div className="space-y-1.5" role="group" aria-label={label}>
        {caption}
        {children}
        {message}
      </div>
    );
  }
  return htmlFor ? (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block">{caption}</label>
      {children}
      {message}
    </div>
  ) : (
    <div className="space-y-1.5">
      <label className="block space-y-1.5">{caption}{children}</label>
      {message}
    </div>
  );
}
