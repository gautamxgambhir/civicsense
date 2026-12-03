'use client';

import { memo, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { ArrowBigUp, Bell, BellOff, Bookmark, Building2, CheckCircle2, Flag, MapPin, MessageSquare, MoreHorizontal, Share2 } from 'lucide-react';
import { cn, formatDistance, placeLabel, timeAgo } from '@/lib/format';
import { useCategories } from '@/components/providers/CategoriesProvider';
import { Avatar, SeverityTag, StatusBadge, SubmissionBadge } from '@/components/ui/primitives';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { PreviewThumb } from './PreviewThumb';
import { useInteraction } from './useInteraction';
import { FlagDialog } from './FlagDialog';
import { useAuth } from '@/components/providers/AuthProvider';
import type { FeedItem } from '@/lib/types';

export async function shareReport(id: string, title: string) {
  const url = `${window.location.origin}/issues/${id}`;
  try {
    if (navigator.share) {
      await navigator.share({ title, text: `${title}, on CivicSense`, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    toast.success('Link copied');
  } catch (err) {
    if ((err as Error).name !== 'AbortError') toast.error('Could not share this link');
  }
}

function ActionButton({ children, onClick, active, label, href }: { children: React.ReactNode; onClick?: () => void; active?: boolean; label?: string; href?: string }) {
  const cls = cn('inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full text-[13px] font-medium transition-colors',
    active ? 'text-civic-400 bg-civic-50' : 'text-text-secondary hover:text-text-primary hover:bg-base-750');
  if (href) return <Link href={href} className={cls} aria-label={label}>{children}</Link>;
  return <button type="button" onClick={onClick} className={cls} aria-pressed={active} aria-label={label}>{children}</button>;
}

/**
 * One report in the feed. Layout follows the reference: a support column on the left,
 * then who and when with the status pill, the title, two or three lines of the report,
 * its facts, and the actions. A photo shows as a small blurred preview beside the title;
 * the report page is where it can be revealed.
 */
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
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const supportLabel = `${support.on ? 'Remove your support' : 'Support this report'}, ${support.count} ${support.count === 1 ? 'supporter' : 'supporters'}`;

  return (
    <article className="card relative overflow-hidden transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-[0_6px_18px_-8px_rgba(16,24,40,0.16)]" aria-labelledby={`t-${item.id}`}>
      <div className="flex">
        {/* Support column */}
        <div className="hidden sm:flex flex-col items-center w-[68px] flex-shrink-0 border-r border-border-subtle pt-3">
          <button onClick={support.toggle} disabled={support.busy} aria-pressed={support.on} aria-label={supportLabel}
            className={cn('relative z-10 w-9 h-9 rounded-full flex items-center justify-center text-civic-400 transition-colors disabled:opacity-60', support.on ? 'bg-civic-50' : 'hover:bg-civic-50')}>
            <ArrowBigUp className={cn('w-[22px] h-[22px]', support.on && 'fill-current')} strokeWidth={1.9} />
          </button>
          <span className={cn('text-[16px] font-bold tabular-nums leading-none mt-1', support.on ? 'text-civic-400' : 'text-text-primary')}>{support.count}</span>
        </div>

        <div className="flex-1 min-w-0 px-4 sm:px-5 pt-3 pb-1.5">
          {/* Who and when, with the status pinned right */}
          <div className="flex items-center gap-2 text-[13px] text-text-muted min-w-0">
            {item.reporter_username ? (
              <Link href={`/profile/${item.reporter_username}`} className="relative z-10 flex items-center gap-2 min-w-0 group/author">
                <Avatar name={item.reporter_name} url={item.reporter_avatar} size={26} />
                <span className="font-semibold text-text-primary truncate min-w-[3rem] group-hover/author:text-civic-400">{item.reporter_name}</span>
              </Link>
            ) : (
              <span className="flex items-center gap-2"><Avatar name="?" size={26} /><span className="font-semibold text-text-primary">Anonymous</span></span>
            )}
            <span aria-hidden>•</span>
            <time dateTime={item.created_at} className="flex-shrink-0">{timeAgo(item.created_at)}</time>
            {item.distance_km != null && <span className="hidden sm:inline-flex items-center gap-2 flex-shrink-0"><span aria-hidden>•</span>{formatDistance(item.distance_km)} away</span>}
            <StatusBadge status={item.status} className="ml-auto flex-shrink-0" />
          </div>

          {/* Title and report text, with the photo preview beside them */}
          <div className="mt-1.5 flex gap-4">
            <div className="min-w-0 flex-1">
              <h2 id={`t-${item.id}`} className="text-[16px] sm:text-[17px] leading-snug font-bold tracking-[-0.01em]">
                {/* The title link stretches over the whole card, so any empty part of the card opens the report */}
                <Link href={`/issues/${item.id}`} className="hover:text-civic-400 focus-visible:underline after:absolute after:inset-0">{item.title}</Link>
              </h2>
              <p className="mt-1 text-[14px] leading-[1.55] text-text-secondary line-clamp-2 sm:line-clamp-3">{item.description}</p>
            </div>
            {item.cover_path && (
              <Link href={`/issues/${item.id}#evidence`} className="relative z-10 flex-shrink-0 mt-0.5 rounded-md" aria-label={`See the ${item.image_count > 1 ? `${item.image_count} photos` : 'photo'} on this report`}>
                <PreviewThumb blur={item.cover_blur} category={category} count={item.image_count} className="w-[76px] h-[60px] sm:w-[104px] sm:h-[78px]" />
              </Link>
            )}
          </div>

          {/* Facts */}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] text-text-secondary">
            <span className="inline-flex items-center gap-1.5"><CategoryIcon icon={category?.icon} className="w-4 h-4 text-text-muted" />{category?.name ?? item.category_slug}</span>
            <SeverityTag severity={item.severity} />
            <span className="inline-flex items-center gap-1.5 min-w-0"><MapPin className="w-4 h-4 flex-shrink-0 text-text-muted" aria-hidden /><span className="truncate max-w-[220px]">{placeLabel(item)}</span></span>
            {item.authority_short_name && <span className="inline-flex items-center gap-1.5" title="Responsible authority"><Building2 className="w-4 h-4 text-text-muted" aria-hidden />{item.authority_short_name}</span>}
          </div>

          {resolved && (
            <div className="mt-2.5 flex items-center gap-2 text-[13px] font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" aria-hidden />
              {item.status === 'verified' ? 'Fix verified by the reporter' : 'Marked fixed by the authority, waiting for the reporter to confirm'}
              {item.resolved_at && <span className="text-text-muted font-normal">• {timeAgo(item.resolved_at)}</span>}
            </div>
          )}

          {/* Actions */}
          <div className="relative z-10 mt-1.5 -mx-2.5 flex items-center gap-0.5">
            <span className="sm:hidden">
              <ActionButton onClick={support.toggle} active={support.on} label={supportLabel}>
                <ArrowBigUp className={cn('w-[18px] h-[18px]', support.on && 'fill-current')} strokeWidth={1.9} /> {support.count}
              </ActionButton>
            </span>
            <ActionButton href={`/issues/${item.id}#comments`} label={`${item.comment_count} ${item.comment_count === 1 ? 'comment' : 'comments'}`}>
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
              <ActionButton onClick={() => setMenu((v) => !v)} label="More actions"><MoreHorizontal className="w-[18px] h-[18px]" /></ActionButton>
              {menu && (
                <div className="absolute right-0 bottom-full mb-1 w-52 card shadow-pop p-1.5 z-20 text-[14px]" role="menu">
                  <button role="menuitem" onClick={() => { setMenu(false); follow.toggle(); }} className="w-full flex items-center gap-2.5 px-3 h-9 rounded-md text-left text-text-secondary hover:bg-base-750 hover:text-text-primary">
                    {follow.on ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />} {follow.on ? 'Stop following' : 'Follow updates'}
                  </button>
                  <button role="menuitem" onClick={() => { setMenu(false); if (!user) { window.location.href = '/login'; return; } setFlagOpen(true); }} className="w-full flex items-center gap-2.5 px-3 h-9 rounded-md text-left text-text-secondary hover:bg-base-750 hover:text-text-primary">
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
