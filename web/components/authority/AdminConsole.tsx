'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { getSupabase } from '@/lib/supabase/browser';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/primitives';
import { Select } from '@/components/ui/Select';
import { cn, errorMessage, timeAgo } from '@/lib/format';
import type { Authority, Profile, ReportStatus, UserRole } from '@/lib/types';

interface Flag { id: string; target_type: 'report' | 'comment'; target_id: string; reason: string; details: string | null; created_at: string; status: string }
interface HeldReport { id: string; public_code: string; title: string; status: ReportStatus; moderation_reason: string | null; created_at: string }
interface HeldComment { id: string; report_id: string; body: string; created_at: string }

export function AdminConsole({ isAdmin }: { isAdmin: boolean }) {
  const [tab, setTab] = useState<'moderation' | 'users'>('moderation');
  return (
    <div className="space-y-3">
      <h1 className="text-[24px] leading-tight tracking-tight font-bold">Moderation & admin</h1>
      <div className="flex gap-0.5 card p-1 w-fit" role="tablist">
        {(['moderation', ...(isAdmin ? ['users'] : [])] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t as 'moderation' | 'users')} className={cn('py-1.5 px-4 rounded text-sm font-medium capitalize', tab === t ? 'bg-base-700' : 'text-text-muted')}>{t}</button>
        ))}
      </div>
      {tab === 'moderation' ? <Moderation /> : <Users />}
    </div>
  );
}

function Moderation() {
  const [flags, setFlags] = useState<Flag[] | null>(null);
  const [held, setHeld] = useState<HeldReport[]>([]);
  const [heldComments, setHeldComments] = useState<HeldComment[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const db = getSupabase();
    const [f, r, c] = await Promise.all([
      db.from('content_flags').select('id, target_type, target_id, reason, details, created_at, status').eq('status', 'open').order('created_at').limit(100),
      db.from('reports').select('id, public_code, title, status, moderation_reason, created_at').eq('moderation_state', 'pending_review').order('created_at').limit(100),
      db.from('comments').select('id, report_id, body, created_at').eq('moderation_state', 'pending_review').order('created_at').limit(100),
    ]);
    if (f.error || r.error || c.error) return setError(errorMessage(f.error ?? r.error ?? c.error));
    setFlags(f.data as Flag[]);
    setHeld(r.data as HeldReport[]);
    setHeldComments(c.data as HeldComment[]);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function act(targetType: 'report' | 'comment', id: string, state: 'visible' | 'hidden' | 'removed') {
    const reason = state === 'visible' ? null : prompt('Reason (shown to the author):') ?? null;
    if (state !== 'visible' && reason === null) return;
    const { error } = await getSupabase().rpc('moderate_content', { p_target_type: targetType, p_target_id: id, p_state: state, p_reason: reason });
    if (error) return toast.error(errorMessage(error));
    toast.success('Done');
    load();
  }

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!flags) return <div className="flex items-center gap-2 text-sm text-text-muted"><Spinner /> Loading…</div>;
  if (flags.length === 0 && held.length === 0 && heldComments.length === 0) return <EmptyState title="Queue is clear" body="No open flags or held content." />;

  return (
    <div className="space-y-4">
      {held.length > 0 && (
        <Panel title={`Reports held by automated checks (${held.length})`}>
          {held.map((r) => (
            <Item key={r.id} actions={<><button className="btn-primary-sm" onClick={() => act('report', r.id, 'visible')}>Publish</button><button className="btn-outline-sm" onClick={() => act('report', r.id, 'removed')}>Remove</button></>}>
              <Link href={`/issues/${r.id}`} className="font-medium hover:text-civic-300">{r.title}</Link>
              <p className="text-[12px] text-text-muted">{r.public_code} · {timeAgo(r.created_at)} · {r.moderation_reason}</p>
            </Item>
          ))}
        </Panel>
      )}
      {heldComments.length > 0 && (
        <Panel title={`Held comments (${heldComments.length})`}>
          {heldComments.map((c) => (
            <Item key={c.id} actions={<><button className="btn-primary-sm" onClick={() => act('comment', c.id, 'visible')}>Publish</button><button className="btn-outline-sm" onClick={() => act('comment', c.id, 'removed')}>Remove</button></>}>
              <p className="text-sm whitespace-pre-line line-clamp-3">{c.body}</p>
              <Link href={`/issues/${c.report_id}#comments`} className="text-[12px] text-text-muted hover:text-text-primary">on report · {timeAgo(c.created_at)}</Link>
            </Item>
          ))}
        </Panel>
      )}
      {flags.length > 0 && (
        <Panel title={`Community flags (${flags.length})`}>
          {flags.map((f) => (
            <Item key={f.id} actions={<><button className="btn-outline-sm" onClick={() => act(f.target_type, f.target_id, 'hidden')}>Hide</button><button className="btn-ghost-sm" onClick={() => act(f.target_type, f.target_id, 'visible')}>Dismiss</button></>}>
              <p className="text-sm"><span className="font-semibold capitalize">{f.reason}</span> · {f.target_type}</p>
              {f.details && <p className="text-xs text-text-secondary">{f.details}</p>}
              {f.target_type === 'report' && <Link href={`/issues/${f.target_id}`} className="text-[12px] text-civic-400">Open report</Link>}
              <p className="text-[12px] text-text-muted">{timeAgo(f.created_at)}</p>
            </Item>
          ))}
        </Panel>
      )}
    </div>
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
      <form onSubmit={search} className="flex gap-2"><input className="input" placeholder="Search username or name" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn-outline-sm">{busy ? <Spinner /> : 'Search'}</button></form>
      <p className="text-xs text-text-muted">Moderators review flags and held content; admins also manage roles. Every role change is recorded in the audit log.</p>
      <div className="card divide-y divide-border-subtle">
        {users.map((u) => <UserRow key={u.id} u={u} authorities={authorities} onSave={setRole} />)}
        {users.length === 0 && <p className="p-4 text-sm text-text-muted">No users found.</p>}
      </div>
    </div>
  );
}

function UserRow({ u, authorities, onSave }: { u: Profile; authorities: Pick<Authority, 'id' | 'short_name' | 'name'>[]; onSave: (u: Profile, r: UserRole, a: string | null) => void }) {
  const [role, setRole] = useState<UserRole>(u.role);
  const [auth, setAuth] = useState(u.authority_id ?? '');
  const changed = role !== u.role || (auth || null) !== u.authority_id;
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
      <div className="flex-1 min-w-[160px]"><Link href={`/profile/${u.username}`} className="font-medium hover:text-civic-300">{u.display_name}</Link> <span className="text-xs text-text-muted">@{u.username}</span></div>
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

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="card"><h2 className="px-4 py-2.5 border-b border-border-subtle text-sm font-semibold">{title}</h2><ul className="divide-y divide-border-subtle">{children}</ul></section>;
}
function Item({ children, actions }: { children: React.ReactNode; actions: React.ReactNode }) {
  return <li className="flex flex-wrap items-start gap-3 px-4 py-3"><div className="flex-1 min-w-0 space-y-0.5">{children}</div><div className="flex gap-2">{actions}</div></li>;
}
