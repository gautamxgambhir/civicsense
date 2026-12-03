'use client';

import { useState } from 'react';
import Link from 'next/link';
import { PlusCircle } from 'lucide-react';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { PagedList } from '@/components/report/PagedList';
import { EmptyState } from '@/components/ui/primitives';
import { fetchMyReports } from '@/lib/data/client';
import { STATUS_META } from '@/lib/domain/status';
import { cn } from '@/lib/format';
import type { ReportStatus } from '@/lib/types';

const FILTERS: (ReportStatus | '')[] = ['', 'submitted', 'needs_info', 'in_progress', 'resolved', 'verified', 'rejected', 'closed'];

export default function MyReportsPage() {
  const [status, setStatus] = useState<ReportStatus | ''>('');
  return (
    <CommunityLayout>
      <div className="flex items-end justify-between gap-4 mb-4">
        <div>
          <h1 className="text-[24px] leading-tight tracking-tight font-bold">My reports</h1>
          <p className="text-[14px] text-text-muted mt-1 max-w-[62ch]">Everything you have reported, including anonymous reports. A report marked Under review is visible only to you until a moderator checks it, and you get a notification when they do.</p>
        </div>
        <Link href="/issues/create" className="btn-primary-sm flex-shrink-0"><PlusCircle className="w-4 h-4" /> Report an issue</Link>
      </div>
      <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-2 mb-2">
        {FILTERS.map((s) => (
          <button key={s || 'all'} onClick={() => setStatus(s)} aria-pressed={status === s}
            className={cn('pill px-3.5', status === s ? 'bg-[rgb(var(--chip-on-bg))] border-transparent text-[rgb(var(--chip-on-fg))] font-semibold' : 'pill-off')}>
            {s ? STATUS_META[s].label : 'All'}
          </button>
        ))}
      </div>
      <PagedList
        deps={[status]}
        fetchPage={(offset, limit) => fetchMyReports(offset, limit, status || null)}
        empty={<EmptyState title={status ? `No reports with status “${STATUS_META[status].label}”.` : 'You haven’t reported anything yet.'} body="Spotted a pothole, overflowing drain or dark street? Report it in two minutes." action={<Link href="/issues/create" className="btn-primary-sm">Report an issue</Link>} />}
      />
    </CommunityLayout>
  );
}
