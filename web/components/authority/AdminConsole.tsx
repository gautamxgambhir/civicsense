'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { CheckCircle2, EyeOff, Flag as FlagIcon, MapPin, MessageSquare, ShieldAlert, Trash2 } from 'lucide-react';
import { getSupabase } from '@/lib/supabase/browser';
import { fetchModerationCounts } from '@/lib/data/client';
import { useCategories } from '@/components/providers/CategoriesProvider';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { EmptyState, ErrorState, Modal, Spinner } from '@/components/ui/primitives';
import { Select } from '@/components/ui/Select';
import { cn, errorMessage, placeLabel, timeAgo } from '@/lib/format';
import type { Authority, Profile, UserRole } from '@/lib/types';

type Target = 'report' | 'comment';
type Decision = 'visible' | 'hidden' | 'removed';
type Queue = 'reports' | 'comments' | 'flags' | 'people';

interface HeldReport { id: string; public_code: string; title: string; description: string; category_slug: string; city: string | null; locality: string | null; moderation_reason: string | null; created_at: string }
interface HeldComment { id: string; report_id: string; body: string; created_at: string }
interface Flag { id: string; target_type: Target; target_id: string; reason: string; details: string | null; created_at: string; label?: string }
interface Pending { target: Target; id: string; state: 'hidden' | 'removed'; title: string }

/** Sends one decision to the server, which also notifies the author. */
async function moderate(targetType: Target, targetId: string, state: Decision, reason: string | null) {
  const res = await fetch('/api/moderation', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetType, targetId, state, reason }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Could not save that decision. Try again.');
}

const DONE: Record<Decision, string> = {
  visible: 'Published. The author has been told.',
  hidden: 'Hidden from the public. The author has been told why.',
  removed: 'Removed. The author has been told why.',
};

const destructiveOutline = 'btn-sm border border-red-300 text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-500/10';

export function AdminConsole({ isAdmin }: { isAdmin: boolean }) {
  const [tab, setTab] = useState<Queue>('reports');
  const [counts, setCounts] = useState<Awaited<ReturnType<typeof fetchModerationCounts>> | null>(null);
  const refreshCounts = useCallback(() => { fetchModerationCounts().then(setCounts).catch(() => {}); }, []);
  useEffect(() => { refreshCounts(); }, [refreshCounts]);

  const tabs: { id: Queue; label: string; count?: number }[] = [
    { id: 'reports', label: 'Held reports', count: counts?.reports },
    { id: 'comments', label: 'Held comments', count: counts?.comments },
    { id: 'flags', label: 'Community flags', count: counts?.flags },
    ...(isAdmin ? [{ id: 'people' as const, label: 'People and roles' }] : []),
  ];

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-[24px] leading-tight tracking-tight font-bold">Moderation</h1>
        <p className="mt-1 text-[14px] text-text-secondary max-w-[72ch]">
          Automated checks hold back reports and comments that look like spam or abuse, and people can flag anything that seems wrong.
          Held items stay private until you publish them. Every decision is logged, and the author gets a notification.
        </p>
      </header>

      <div role="tablist" aria-label="Moderation queues" className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={cn('pill', tab === t.id ? 'bg-civic-400 border-civic-400 text-accent-fg font-semibold hover:bg-civic-500' : 'pill-off')}>
            {t.label}
            {t.count != null && (
              <span className={cn('min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold leading-5 text-center tabular-nums',
                tab === t.id ? 'bg-white/20' : t.count > 0 ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' : 'bg-base-700 text-text-muted')}>
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'reports' && <HeldReports onChange={refreshCounts} />}
      {tab === 'comments' && <HeldComments onChange={refreshCounts} />}
      {tab === 'flags' && <Flags onChange={refreshCounts} />}
      {tab === 'people' && isAdmin && <Users />}
    </div>
  );
}

/** Asks for the reason the author will see, then applies a hide or remove decision. */
function DecisionDialog({ pending, onClose, onDone }: { pending: Pending | null; onClose: () => void; onDone: (p: Pending) => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setReason(''); }, [pending]);
  if (!pending) return null;
  const verb = pending.state === 'removed' ? 'Remove' : 'Hide';
  const noun = pending.target === 'report' ? 'report' : 'comment';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!pending || !reason.trim()) return;
    setBusy(true);
    try {
      await moderate(pending.target, pending.id, pending.state, reason.trim());
      toast.success(DONE[pending.state]);
      onDone(pending);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`${verb} this ${noun}?`}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-[14px] text-text-secondary">
          <span className="font-medium text-text-primary">{pending.title}</span>
          {pending.state === 'removed'
            ? ` will be taken down for everyone except moderators.`
            : ` will stay hidden from the public feed. You can publish it later.`}
        </p>
        <label className="block space-y-1.5">
          <span className="block text-[13px] font-medium">Reason the author will see</span>
          <textarea className="textarea" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: this is an advertisement, not a civic issue." autoFocus required />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost-sm" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={busy || !reason.trim()}
            className={pending.state === 'removed' ? 'btn-sm bg-red-600 text-white hover:bg-red-700' : 'btn-primary-sm'}>
            {busy && <Spinner />} {verb} {noun}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function useQueue<T extends { id: string }>(query: () => Promise<{ data: unknown; error: unknown }>, onChange: () => void) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    const { data, error: e } = await query();
    if (e) return setError(errorMessage(e));
    setRows(data as T[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);
  const drop = (id: string) => { setRows((r) => r?.filter((x) => x.id !== id) ?? r); onChange(); };
  return { rows, error, load, drop };
}

function QueueState({ error, rows, onRetry, empty }: { error: string | null; rows: unknown[] | null; onRetry: () => void; empty: React.ReactNode }) {
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (!rows) return <div className="flex items-center gap-2 text-[14px] text-text-muted py-6"><Spinner /> Loading the queue…</div>;
  if (rows.length === 0) return <>{empty}</>;
  return null;
}

function HeldReports({ onChange }: { onChange: () => void }) {
  const { bySlug } = useCategories();
  const q = useQueue<HeldReport>(() => getSupabase().from('reports')
    .select('id, public_code, title, description, category_slug, city, locality, moderation_reason, created_at')
    .eq('moderation_state', 'pending_review').order('created_at').limit(100) as never, onChange);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function publish(r: HeldReport) {
    setBusyId(r.id);
    try { await moderate('report', r.id, 'visible', null); toast.success(DONE.visible); q.drop(r.id); }
    catch (err) { toast.error(errorMessage(err)); }
    finally { setBusyId(null); }
  }

  const state = <QueueState error={q.error} rows={q.rows} onRetry={q.load}
    empty={<EmptyState icon={<CheckCircle2 className="w-7 h-7" />} title="No reports are waiting" body="When an automated check holds a report back, it appears here for you to publish or remove." />} />;
  if (!q.rows || q.error || q.rows.length === 0) return state;

  return (
    <>
      <ul className="space-y-3">
        {q.rows.map((r) => {
          const cat = bySlug(r.category_slug);
          return (
            <li key={r.id} className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-text-muted">
                <span className="inline-flex items-center gap-1.5 text-text-secondary"><CategoryIcon icon={cat?.icon} className="w-4 h-4" />{cat?.name ?? r.category_slug}</span>
                <span className="inline-flex items-center gap-1.5"><MapPin className="w-4 h-4" aria-hidden />{placeLabel(r)}</span>
                <span>{r.public_code}</span>
                <span>{timeAgo(r.created_at)}</span>
              </div>
              <h2 className="mt-1.5 text-[16px] font-bold leading-snug">
                <Link href={`/issues/${r.id}`} className="hover:text-civic-400">{r.title}</Link>
              </h2>
              <p className="mt-1 text-[14px] text-text-secondary line-clamp-3">{r.description}</p>
              {r.moderation_reason && (
                <p className="mt-2.5 inline-flex items-start gap-1.5 rounded-md bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-2.5 py-1.5 text-[13px] text-amber-900 dark:text-amber-200">
                  <ShieldAlert className="w-4 h-4 mt-px flex-shrink-0" aria-hidden />{r.moderation_reason}
                </p>
              )}
              <div className="mt-3.5 flex flex-wrap gap-2">
                <button className="btn-primary-sm" disabled={busyId === r.id} onClick={() => publish(r)}>{busyId === r.id ? <Spinner /> : <CheckCircle2 className="w-4 h-4" />} Publish</button>
                <button className="btn-outline-sm" onClick={() => setPending({ target: 'report', id: r.id, state: 'hidden', title: r.title })}><EyeOff className="w-4 h-4" /> Keep hidden</button>
                <button className={destructiveOutline} onClick={() => setPending({ target: 'report', id: r.id, state: 'removed', title: r.title })}><Trash2 className="w-4 h-4" /> Remove</button>
              </div>
            </li>
          );
        })}
      </ul>
      <DecisionDialog pending={pending} onClose={() => setPending(null)} onDone={(p) => { setPending(null); q.drop(p.id); }} />
    </>
  );
}

function HeldComments({ onChange }: { onChange: () => void }) {
  const q = useQueue<HeldComment>(() => getSupabase().from('comments')
    .select('id, report_id, body, created_at').eq('moderation_state', 'pending_review').order('created_at').limit(100) as never, onChange);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function publish(c: HeldComment) {
    setBusyId(c.id);
    try { await moderate('comment', c.id, 'visible', null); toast.success(DONE.visible); q.drop(c.id); }
    catch (err) { toast.error(errorMessage(err)); }
    finally { setBusyId(null); }
  }

  const state = <QueueState error={q.error} rows={q.rows} onRetry={q.load}
    empty={<EmptyState icon={<MessageSquare className="w-7 h-7" />} title="No comments are waiting" body="Comments that look like spam or abuse are held here before anyone else sees them." />} />;
  if (!q.rows || q.error || q.rows.length === 0) return state;

  return (
    <>
      <ul className="space-y-3">
        {q.rows.map((c) => (
          <li key={c.id} className="card p-4 sm:p-5">
            <p className="text-[14px] whitespace-pre-line line-clamp-4">{c.body}</p>
            <p className="mt-1.5 text-[13px] text-text-muted">
              <Link href={`/issues/${c.report_id}#comments`} className="text-civic-400 hover:text-civic-300 font-medium">Open the report</Link> • {timeAgo(c.created_at)}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn-primary-sm" disabled={busyId === c.id} onClick={() => publish(c)}>{busyId === c.id ? <Spinner /> : <CheckCircle2 className="w-4 h-4" />} Publish</button>
              <button className={destructiveOutline} onClick={() => setPending({ target: 'comment', id: c.id, state: 'removed', title: 'This comment' })}><Trash2 className="w-4 h-4" /> Remove</button>
            </div>
          </li>
        ))}
      </ul>
      <DecisionDialog pending={pending} onClose={() => setPending(null)} onDone={(p) => { setPending(null); q.drop(p.id); }} />
    </>
  );
}

function Flags({ onChange }: { onChange: () => void }) {
  const q = useQueue<Flag>(async () => {
    const db = getSupabase();
    const res = await db.from('content_flags').select('id, target_type, target_id, reason, details, created_at').eq('status', 'open').order('created_at').limit(100);
    if (res.error || !res.data) return res;
    // Show what was flagged, not just an id
    const flags = res.data as Flag[];
    const reportIds = flags.filter((f) => f.target_type === 'report').map((f) => f.target_id);
    const commentIds = flags.filter((f) => f.target_type === 'comment').map((f) => f.target_id);
    const [r, c] = await Promise.all([
      reportIds.length ? db.from('reports').select('id, title').in('id', reportIds) : Promise.resolve({ data: [] }),
      commentIds.length ? db.from('comments').select('id, body').in('id', commentIds) : Promise.resolve({ data: [] }),
    ]);
    const label = new Map<string, string>([
      ...((r.data ?? []) as { id: string; title: string }[]).map((x) => [x.id, x.title] as [string, string]),
      ...((c.data ?? []) as { id: string; body: string }[]).map((x) => [x.id, x.body] as [string, string]),
    ]);
    return { data: flags.map((f) => ({ ...f, label: label.get(f.target_id) })), error: null };
  }, onChange);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function dismiss(f: Flag) {
    setBusyId(f.id);
    try { await moderate(f.target_type, f.target_id, 'visible', null); toast.success('Flag dismissed. The content stays public.'); q.load(); onChange(); }
    catch (err) { toast.error(errorMessage(err)); }
    finally { setBusyId(null); }
  }

  const state = <QueueState error={q.error} rows={q.rows} onRetry={q.load}
    empty={<EmptyState icon={<FlagIcon className="w-7 h-7" />} title="No open flags" body="When someone uses “Report a problem” on a report or comment, it shows up here." />} />;
  if (!q.rows || q.error || q.rows.length === 0) return state;

  return (
    <>
      <ul className="space-y-3">
        {q.rows.map((f) => (
          <li key={f.id} className="card p-4 sm:p-5">
            <p className="text-[13px] text-text-muted"><span className="font-semibold text-text-primary capitalize">{f.reason.replace(/_/g, ' ')}</span> • flagged {f.target_type} • {timeAgo(f.created_at)}</p>
            {f.label && <p className="mt-1.5 text-[14px] font-medium line-clamp-2">{f.label}</p>}
            {f.details && <p className="mt-1 text-[14px] text-text-secondary">“{f.details}”</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className="btn-outline-sm" onClick={() => setPending({ target: f.target_type, id: f.target_id, state: 'hidden', title: f.label ?? `This ${f.target_type}` })}><EyeOff className="w-4 h-4" /> Hide {f.target_type}</button>
              <button className="btn-ghost-sm" disabled={busyId === f.id} onClick={() => dismiss(f)}>{busyId === f.id && <Spinner />} Dismiss flag</button>
              {f.target_type === 'report' && <Link href={`/issues/${f.target_id}`} className="text-[13px] font-semibold text-civic-400 hover:text-civic-300 ml-1">Open report</Link>}
            </div>
          </li>
        ))}
      </ul>
      <DecisionDialog pending={pending} onClose={() => setPending(null)} onDone={() => { setPending(null); q.load(); onChange(); }} />
    </>
  );
}

function Users() {
  const [q, setQ] = useState('');
  const [users, setUsers] = useState<Profile[]>([]);
  const [authorities, setAuthorities] = useState<Pick<Authority, 'id' | 'short_name' | 'name'>[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getSupabase().from('authorities').select('id, short_name, name').order('name').then(({ data }) => setAuthorities(data ?? []));
  }, []);

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    const term = q.trim().toLowerCase().replace(/[%_]/g, '');
    let query = getSupabase().from('profiles').select('*').order('created_at', { ascending: false }).limit(30);
    if (term) query = query.or(`username.ilike.%${term}%,display_name.ilike.%${term}%`);
    const { data, error } = await query;
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    setUsers(data as Profile[]);
  }
  useEffect(() => {
    search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function setRole(u: Profile, role: UserRole, authorityId: string | null) {
    if (role === 'authority' && !authorityId) return toast.error('Choose the authority this officer belongs to.');
    const { error } = await getSupabase().rpc('admin_set_user_role', { p_user_id: u.id, p_role: role, p_authority_id: authorityId });
    if (error) return toast.error(errorMessage(error));
    toast.success(`@${u.username} is now ${role}`);
    search();
  }

  return (
    <div className="space-y-3">
      <form onSubmit={search} className="flex gap-2">
        <input className="input" placeholder="Search by username or name" aria-label="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn-outline">{busy ? <Spinner /> : 'Search'}</button>
      </form>
      <p className="text-[13px] text-text-muted">Moderators review held content and flags. Admins can also change roles. Every role change is recorded in the audit log.</p>
      <div className="card divide-y divide-border-subtle">
        {users.map((u) => <UserRow key={u.id} u={u} authorities={authorities} onSave={setRole} />)}
        {users.length === 0 && <p className="p-4 text-[14px] text-text-muted">No one matches that search.</p>}
      </div>
    </div>
  );
}

function UserRow({ u, authorities, onSave }: { u: Profile; authorities: Pick<Authority, 'id' | 'short_name' | 'name'>[]; onSave: (u: Profile, r: UserRole, a: string | null) => void }) {
  const [role, setRole] = useState<UserRole>(u.role);
  const [auth, setAuth] = useState(u.authority_id ?? '');
  const changed = role !== u.role || (auth || null) !== u.authority_id;
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-[14px]">
      <div className="flex-1 min-w-[160px]"><Link href={`/profile/${u.username}`} className="font-semibold hover:text-civic-400">{u.display_name}</Link> <span className="text-[13px] text-text-muted">@{u.username}</span></div>
      <Select<UserRole> size="sm" className="!w-[140px]" value={role} onChange={setRole} ariaLabel="Role"
        options={[{ value: 'citizen', label: 'Citizen' }, { value: 'moderator', label: 'Moderator' }, { value: 'admin', label: 'Admin' }]} />
      {role === 'authority' && (
        <Select size="sm" className="!w-[180px]" value={auth} onChange={setAuth} ariaLabel="Authority" placeholder="Authority…"
          options={authorities.map((a) => ({ value: a.id, label: a.short_name }))} />
      )}
      <button className="btn-primary-sm" disabled={!changed} onClick={() => onSave(u, role, role === 'authority' ? auth || null : null)}>Save</button>
    </div>
  );
}
