'use client';

import Link from 'next/link';
import { ArrowUp, EyeOff, MessageSquare } from 'lucide-react';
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

export function ReportRow({ r }: { r: ReportRowData }) {
  const { bySlug } = useCategories();
  const c = bySlug(r.category_slug);
  return (
    <li>
      <Link href={`/issues/${r.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-base-750 group">
        <CategoryIcon icon={c?.icon} color={c?.color} className="mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium group-hover:text-civic-300 line-clamp-1">{r.title}</p>
          <p className="text-[11px] text-text-muted mt-0.5 flex flex-wrap items-center gap-x-2">
            <span className="font-mono">{r.public_code}</span>
            <span>{placeLabel(r)}</span>
            <span>{timeAgo(r.created_at)}</span>
            <span className="inline-flex items-center gap-0.5"><ArrowUp className="w-3 h-3" aria-hidden />{r.support_count}</span>
            <span className="inline-flex items-center gap-0.5"><MessageSquare className="w-3 h-3" aria-hidden />{r.comment_count}</span>
            {r.is_anonymous && <span className="inline-flex items-center gap-0.5"><EyeOff className="w-3 h-3" aria-hidden />anonymous</span>}
            {r.moderation_state && r.moderation_state !== 'visible' && <span className="text-amber-700 dark:text-amber-300">under review</span>}
          </p>
        </div>
        <StatusBadge status={r.status} />
      </Link>
    </li>
  );
}
