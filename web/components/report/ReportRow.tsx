'use client';

import Link from 'next/link';
import { ArrowUp, EyeOff, MessageSquare, ShieldAlert } from 'lucide-react';
import { useCategories } from '@/components/providers/CategoriesProvider';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { StatusBadge } from '@/components/ui/primitives';
import { placeLabel, timeAgo } from '@/lib/format';
import type { ModerationState, ReportStatus } from '@/lib/types';

export interface ReportRowData {
  id: string;
  public_code: string;
  title: string;
  status: ReportStatus;
  category_slug: string;
  city: string | null;
  locality: string | null;
  created_at: string;
  support_count: number;
  comment_count: number;
  is_anonymous?: boolean;
  moderation_state?: ModerationState;
}

const MOD_LABEL: Partial<Record<ModerationState, string>> = { pending_review: 'Under review', hidden: 'Hidden by a moderator', removed: 'Removed by a moderator' };
const MOD_HINT: Partial<Record<ModerationState, string>> = {
  pending_review: 'Only you can see this until a moderator checks it. You will get a notification when they do.',
  hidden: 'A moderator hid this from the public feed. Open the report to see why.',
  removed: 'A moderator removed this report. Open it to see why.',
};

export function ReportRow({ r }: { r: ReportRowData }) {
  const { bySlug } = useCategories();
  const c = bySlug(r.category_slug);
  return (
    <li>
      <Link href={`/issues/${r.id}`} className="flex items-start gap-3 px-4 py-3.5 hover:bg-base-750 group">
        <span className="cat-ink mt-0.5" style={{ '--cat': c?.color ?? '#0F6B65' } as React.CSSProperties}><CategoryIcon icon={c?.icon} /></span>
        <div className="flex-1 min-w-0">
          <p className="text-[14.5px] font-semibold group-hover:text-civic-400 line-clamp-1">{r.title}</p>
          <p className="text-[12.5px] text-text-muted mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>{r.public_code}</span>
            <span>{placeLabel(r)}</span>
            <span>{timeAgo(r.created_at)}</span>
            <span className="inline-flex items-center gap-0.5"><ArrowUp className="w-3 h-3" aria-hidden />{r.support_count}</span>
            <span className="inline-flex items-center gap-0.5"><MessageSquare className="w-3 h-3" aria-hidden />{r.comment_count}</span>
            {r.is_anonymous && <span className="inline-flex items-center gap-0.5"><EyeOff className="w-3 h-3" aria-hidden />anonymous</span>}
          </p>
        </div>
        <span className="flex flex-col items-end gap-1.5 flex-shrink-0">
          <StatusBadge status={r.status} />
          {r.moderation_state && r.moderation_state !== 'visible' && (
            <span className="inline-flex items-center gap-1 h-6 px-2.5 rounded-full border text-[12px] font-semibold whitespace-nowrap bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30"
              title={MOD_HINT[r.moderation_state] ?? ''}>
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden />{MOD_LABEL[r.moderation_state] ?? 'Under review'}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
