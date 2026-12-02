import { Check, MessageSquareReply, ShieldCheck, Sparkles, UserCog, Wrench } from 'lucide-react';
import { LIFECYCLE_RAIL, STATUS_META, railIndex } from '@/lib/domain/status';
import { cn, formatDateTime, timeAgo } from '@/lib/format';
import type { ReportStatus, ReportUpdate, StatusHistoryEntry } from '@/lib/types';
import type { ReportDetail } from '@/lib/data/client';

export function StatusRail({ status }: { status: ReportStatus }) {
  const idx = railIndex(status);
  const off = ['rejected', 'duplicate'].includes(status);
  return (
    <div>
      <ol className="flex items-center" aria-label="Report progress">
        {LIFECYCLE_RAIL.map((s, i) => {
          const done = !off && idx >= i;
          const current = !off && idx === i;
          return (
            <li key={s} className="flex-1 flex items-center last:flex-none">
              <span className={cn('relative flex items-center justify-center w-5 h-5 rounded-full border text-[12px] flex-shrink-0',
                done ? 'bg-civic-400 border-civic-400 text-accent-fg' : 'bg-base-800 border-border-strong text-text-muted',
                current && 'ring-2 ring-civic-400/30')} aria-current={current ? 'step' : undefined} title={STATUS_META[s].label}>
                {done ? <Check className="w-3 h-3" strokeWidth={3} /> : i + 1}
              </span>
              {i < LIFECYCLE_RAIL.length - 1 && <span className={cn('h-0.5 flex-1 mx-1', !off && idx > i ? 'bg-civic-400' : 'bg-border-default')} />}
            </li>
          );
        })}
      </ol>
      <div className="hidden sm:flex justify-between mt-1.5 text-[12px] text-text-muted">
        {LIFECYCLE_RAIL.map((s) => <span key={s} className="w-16 text-center first:text-left last:text-right first:w-auto last:w-auto">{STATUS_META[s].label}</span>)}
      </div>
      <p className="text-xs text-text-secondary mt-2">{STATUS_META[status].explain}</p>
    </div>
  );
}

type Entry =
  | { kind: 'status'; at: string; h: StatusHistoryEntry }
  | { kind: 'update'; at: string; u: ReportUpdate };

const UPDATE_LABEL: Record<ReportUpdate['kind'], string> = {
  note: 'Official update', info_request: 'Information requested', info_response: 'Reporter responded',
  assignment: 'Assignment', resolution: 'Resolution note',
};

export function StatusTimeline({ detail }: { detail: ReportDetail }) {
  const entries: Entry[] = [
    ...detail.history.map((h) => ({ kind: 'status' as const, at: h.created_at, h })),
    // info requests and resolution notes are already shown as the note on their status change
    ...detail.updates.filter((u) => u.kind !== 'info_request' && u.kind !== 'resolution').map((u) => ({ kind: 'update' as const, at: u.created_at, u })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  if (entries.length === 0) return <p className="text-xs text-text-muted">No activity recorded yet.</p>;

  return (
    <ol className="relative border-l border-border-default ml-2 space-y-4">
      {entries.map((e) => {
        if (e.kind === 'status') {
          const actor = e.h.changed_by_public ? detail.actors[e.h.changed_by_public] : null;
          const who = e.h.actor_role === 'integration' ? 'Authority system (synced)'
            : e.h.actor_role === 'system' ? 'CivicSense'
              : e.h.actor_role === 'citizen' ? (detail.report.is_anonymous && !detail.reporter ? 'Reporter' : actor?.display_name ?? 'Reporter')
                : actor ? `${actor.display_name} · ${e.h.actor_role}` : e.h.actor_role;
          return (
            <li key={`s-${e.h.id}`} className="ml-4">
              <span className={cn('absolute -left-[5px] mt-1.5 w-2.5 h-2.5 rounded-full border-2 border-base-900', STATUS_META[e.h.to_status].dot)} aria-hidden />
              <div className="text-sm"><span className="font-medium">{e.h.from_status ? `Status → ${STATUS_META[e.h.to_status].label}` : 'Report submitted'}</span></div>
              <div className="text-[12px] text-text-muted" title={formatDateTime(e.at)}>{who} · {timeAgo(e.at)}</div>
              {e.h.note && <p className="text-xs text-text-secondary mt-1 whitespace-pre-line">{e.h.note}</p>}
            </li>
          );
        }
        const actor = e.u.author_public_id ? detail.actors[e.u.author_public_id] : null;
        const Icon = e.u.kind === 'info_response' ? MessageSquareReply : e.u.kind === 'assignment' ? UserCog : e.u.kind === 'resolution' ? Wrench : ShieldCheck;
        return (
          <li key={`u-${e.u.id}`} className="ml-4">
            <span className="absolute -left-[7px] mt-1 w-3.5 h-3.5 rounded-full bg-base-900 flex items-center justify-center" aria-hidden><Icon className="w-3 h-3 text-amber-700 dark:text-amber-300" /></span>
            <div className="text-sm font-medium">{UPDATE_LABEL[e.u.kind]}</div>
            <div className="text-[12px] text-text-muted">{actor?.display_name ?? (e.u.kind === 'info_response' ? 'Reporter' : 'Authority')} · {timeAgo(e.at)}</div>
            <p className="text-xs text-text-secondary mt-1 whitespace-pre-line">{e.u.body}</p>
          </li>
        );
      })}
    </ol>
  );
}

export function AiLabel() {
  return <span className="inline-flex items-center gap-1 text-[12px] font-medium text-civic-300/80 bg-civic-400/10 border border-civic-400/20 rounded px-1.5 py-0.5"><Sparkles className="w-3 h-3" aria-hidden /> AI-generated</span>;
}
