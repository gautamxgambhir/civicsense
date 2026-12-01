'use client';

import { memo, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { ArrowBigUp, Bell, BellOff, Bookmark, Building2, CheckCircle2, Flag, MapPin, MessageSquare, MoreHorizontal, Share2 } from 'lucide-react';
import { cn, formatDistance, placeLabel, timeAgo } from '@/lib/format';
import { useCategories } from '@/components/providers/CategoriesProvider';
import { Avatar, SeverityTag, StatusBadge, SubmissionBadge } from '@/components/ui/primitives';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { EvidenceImage } from './EvidenceImage';
import { useInteraction } from './useInteraction';
import { FlagDialog } from './FlagDialog';
import { useAuth } from '@/components/providers/AuthProvider';
import type { FeedItem } from '@/lib/types';

export async function shareReport(id: string, title: string) {
  const url = `${window.location.origin}/issues/${id}`;
  try {
    if (navigator.share) {
      await navigator.share({ title, text: `${title} — on CivicSense`, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    toast.success('Link copied');
  } catch (err) {
    if ((err as Error).name !== 'AbortError') toast.error('Could not share this link');
  }
}

function ActionButton({ children, onClick, active, label, href }: { children: React.ReactNode; onClick?: () => void; active?: boolean; label?: string; href?: string }) {
  const cls = cn('inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-[13px] font-medium transition-colors',
    active ? 'text-civic-400 bg-civic-400/10' : 'text-text-muted hover:text-text-primary hover:bg-base-750');
  if (href) return <Link href={href} className={cls} aria-label={label}>{children}</Link>;
  return <button type="button" onClick={onClick} className={cls} aria-pressed={active} aria-label={label}>{children}</button>;
}

function FeedCardInner({ item }: { item: FeedItem }) {
  const { bySlug } = useCategories();
  const { user } = useAuth();
  const category = bySlug(item.category_slug);
  const support = useInteraction('report_supports', item.id, item.has_supported, item.support_count);
  const save = useInteraction('saved_reports', item.id, item.has_saved);
  const follow = useInteraction('report_follows', item.id, item.is_following);
  const [menu, setMenu] = useState(false);
  const [flagOpen, setFlagOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const resolved = item.status === 'resolved' || item.status === 'verified';

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && setMenu(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  const supportLabel = `${support.on ? 'Remove support' : 'Support this issue'}, ${support.count} supporters`;

  return (
    <article className="card overflow-hidden transition-[border-color,box-shadow] hover:border-border-strong" aria-labelledby={`t-${item.id}`}>
      <div className="flex">
        {/* Vote rail */}
        <div className="hidden sm:flex flex-col items-center pt-4 w-14 flex-shrink-0 border-r border-border-subtle">
          <button onClick={support.toggle} disabled={support.busy} aria-pressed={support.on} aria-label={supportLabel}
            className={cn('w-9 h-9 rounded-md flex items-center justify-center transition-colors', support.on ? 'text-civic-400 bg-civic-400/10' : 'text-text-muted hover:text-civic-400 hover:bg-base-750')}>
            <ArrowBigUp className={cn('w-6 h-6', support.on && 'fill-current')} strokeWidth={1.75} />
          </button>
          <span className={cn('text-sm font-semibold tabular-nums mt-0.5', support.on ? 'text-civic-400' : 'text-text-secondary')}>{support.count}</span>
        </div>

        <div className="flex-1 min-w-0 px-4 sm:px-5 pt-4">
          {/* Meta */}
          <div className="flex items-center gap-2 text-[13px] text-text-muted min-w-0">
            {item.reporter_username ? (
              <Link href={`/profile/${item.reporter_username}`} className="flex items-center gap-2 min-w-0 hover:text-text-primary">
                <Avatar name={item.reporter_name} url={item.reporter_avatar} size={22} />
                <span className="font-medium text-text-secondary truncate min-w-[3.5rem]">{item.reporter_name}</span>
              </Link>
            ) : (
              <span className="flex items-center gap-2"><Avatar name="?" size={22} /><span className="font-medium text-text-secondary">Anonymous</span></span>
            )}
            <span aria-hidden>·</span>
            <time dateTime={item.created_at} className="flex-shrink-0">{timeAgo(item.created_at)}</time>
            {item.distance_km != null && <span className="hidden sm:inline-flex items-center gap-2 flex-shrink-0"><span aria-hidden>·</span>{formatDistance(item.distance_km)} away</span>}
            <StatusBadge status={item.status} className="ml-auto flex-shrink-0" />
          </div>

          {/* Title + body */}
          <h2 id={`t-${item.id}`} className="mt-2.5 text-[16px] leading-snug font-semibold">
            <Link href={`/issues/${item.id}`} className="hover:text-civic-400 focus-visible:underline">{item.title}</Link>
          </h2>
          <p className="mt-1 text-sm text-text-secondary leading-relaxed line-clamp-3">{item.description}</p>

          {/* Facts */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-text-muted">
            <span className="inline-flex items-center gap-1.5 text-text-secondary"><CategoryIcon icon={category?.icon} className="w-4 h-4 text-text-muted" />{category?.name ?? item.category_slug}</span>
            <SeverityTag severity={item.severity} />
            <span className="inline-flex items-center gap-1.5 min-w-0"><MapPin className="w-4 h-4 flex-shrink-0" aria-hidden /><span className="truncate max-w-[220px]">{placeLabel(item)}</span></span>
            {item.authority_short_name && <span className="inline-flex items-center gap-1.5"><Building2 className="w-4 h-4" aria-hidden />{item.authority_short_name}</span>}
          </div>

          {item.cover_path && (
            <div className="mt-3">
              <EvidenceImage path={item.cover_path} blurDataUrl={item.cover_blur} alt={`Evidence photo for ${item.title}`} count={item.image_count} className="rounded-md border border-border-subtle" />
            </div>
          )}

          {resolved && (
            <div className="mt-3 flex items-center gap-2 text-[13px] text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" aria-hidden />
              {item.status === 'verified' ? 'Fix verified by the reporter' : 'Marked resolved by the authority — awaiting verification'}
              {item.resolved_at && <span className="text-text-muted">· {timeAgo(item.resolved_at)}</span>}
            </div>
          )}

          {/* Actions */}
          <div className="mt-2 -mx-2.5 py-2 flex items-center gap-0.5">
            <span className="sm:hidden">
              <ActionButton onClick={support.toggle} active={support.on} label={supportLabel}>
                <ArrowBigUp className={cn('w-5 h-5', support.on && 'fill-current')} strokeWidth={1.75} /> {support.count}
              </ActionButton>
            </span>
            <ActionButton href={`/issues/${item.id}#comments`} label={`${item.comment_count} comments`}>
              <MessageSquare className="w-4 h-4" /> {item.comment_count}<span className="hidden sm:inline">&nbsp;{item.comment_count === 1 ? 'comment' : 'comments'}</span>
            </ActionButton>
            <ActionButton onClick={save.toggle} active={save.on} label={save.on ? 'Remove from saved' : 'Save'}>
              <Bookmark className={cn('w-4 h-4', save.on && 'fill-current')} /><span className="hidden sm:inline">{save.on ? 'Saved' : 'Save'}</span>
            </ActionButton>
            <ActionButton onClick={() => shareReport(item.id, item.title)} label="Share">
              <Share2 className="w-4 h-4" /><span className="hidden sm:inline">Share</span>
            </ActionButton>
            {item.submission_state && <span className="hidden md:inline-flex ml-2"><SubmissionBadge state={item.submission_state} short /></span>}
            <div className="relative ml-auto" ref={menuRef}>
              <ActionButton onClick={() => setMenu((v) => !v)} label="More actions"><MoreHorizontal className="w-4 h-4" /></ActionButton>
              {menu && (
                <div className="absolute right-0 bottom-full mb-1 w-48 card shadow-pop py-1 z-20 text-sm" role="menu">
                  <button role="menuitem" onClick={() => { setMenu(false); follow.toggle(); }} className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-text-secondary hover:bg-base-750 hover:text-text-primary">
                    {follow.on ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />} {follow.on ? 'Unfollow' : 'Follow updates'}
                  </button>
                  <button role="menuitem" onClick={() => { setMenu(false); if (!user) { window.location.href = '/login'; return; } setFlagOpen(true); }} className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-text-secondary hover:bg-base-750 hover:text-text-primary">
                    <Flag className="w-4 h-4" /> Report a problem
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      {flagOpen && <FlagDialog open={flagOpen} onClose={() => setFlagOpen(false)} targetType="report" targetId={item.id} />}
    </article>
  );
}

export const FeedCard = memo(FeedCardInner);
