'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, BadgeCheck, CheckCheck, MessageSquare, Send, Sparkles, TrendingUp, Wrench } from 'lucide-react';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { useAuth } from '@/components/providers/AuthProvider';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/primitives';
import { fetchNotifications, markNotificationsRead } from '@/lib/data/client';
import { cn, errorMessage, timeAgo } from '@/lib/format';
import type { Notification } from '@/lib/types';

const ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  comment: MessageSquare, reply: MessageSquare, support_milestone: TrendingUp, resolved: Wrench,
  submission_update: Send, status_changed: BadgeCheck, report_submitted: Sparkles, info_requested: Bell,
};

export default function NotificationsPage() {
  const { refreshUnread } = useAuth();
  const [items, setItems] = useState<Notification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (before?: string) => {
    setBusy(true);
    setError(null);
    try {
      const page = await fetchNotifications(30, before);
      setItems((prev) => (before ? [...(prev ?? []), ...page] : page));
      setMore(page.length === 30);
    } catch (err) {
      setError(errorMessage(err, 'Could not load notifications.'));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function markAll() {
    try {
      await markNotificationsRead();
      setItems((prev) => prev?.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })) ?? null);
      refreshUnread();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function open(n: Notification) {
    if (!n.read_at) {
      markNotificationsRead([n.id]).then(refreshUnread).catch(() => undefined);
      setItems((prev) => prev?.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)) ?? null);
    }
  }

  const unread = items?.filter((n) => !n.read_at).length ?? 0;

  return (
    <CommunityLayout>
      <div className="flex items-end justify-between mb-3">
        <div>
          <h1 className="text-[24px] leading-tight tracking-tight font-bold">Notifications</h1>
          <p className="text-xs text-text-muted">Updates on your reports and the reports you follow.</p>
        </div>
        {unread > 0 && <button className="btn-outline-sm" onClick={markAll}><CheckCheck className="w-3.5 h-3.5" /> Mark all read</button>}
      </div>
      {error && <ErrorState message={error} onRetry={() => load()} />}
      {!items && !error ? (
        <div className="flex items-center gap-2 text-sm text-text-muted py-6"><Spinner /> Loading…</div>
      ) : items && items.length === 0 ? (
        <EmptyState icon={<Bell className="w-6 h-6" />} title="No notifications yet" body="You’ll hear here when the authority updates your report, someone comments, or a followed report changes." />
      ) : items ? (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-border-subtle">
            {items.map((n) => {
              const Icon = ICON[n.type] ?? Bell;
              const body = (
                <div className={cn('flex items-start gap-3 px-4 py-3', !n.read_at && 'bg-civic-400/[0.04]')}>
                  <Icon className={cn('w-4 h-4 mt-0.5 flex-shrink-0', n.read_at ? 'text-text-muted' : 'text-civic-400')} />
                  <div className="flex-1 min-w-0">
                    <p className={cn('text-sm', !n.read_at && 'font-semibold')}>{n.title}</p>
                    {n.body && <p className="text-xs text-text-muted line-clamp-2 mt-0.5">{n.body}</p>}
                  </div>
                  <span className="text-[12px] text-text-muted flex-shrink-0">{timeAgo(n.created_at)}</span>
                  {!n.read_at && <span className="w-2 h-2 rounded-full bg-civic-400 mt-1.5 flex-shrink-0" aria-label="Unread" />}
                </div>
              );
              return (
                <li key={n.id}>
                  {n.report_id ? <Link href={`/issues/${n.report_id}`} onClick={() => open(n)} className="block hover:bg-base-750">{body}</Link> : <button className="w-full text-left hover:bg-base-750" onClick={() => open(n)}>{body}</button>}
                </li>
              );
            })}
          </ul>
          {more && <div className="p-3 text-center border-t border-border-subtle"><button className="btn-ghost-sm" disabled={busy} onClick={() => load(items[items.length - 1]?.created_at)}>{busy ? <Spinner /> : 'Older'}</button></div>}
        </div>
      ) : null}
    </CommunityLayout>
  );
}
