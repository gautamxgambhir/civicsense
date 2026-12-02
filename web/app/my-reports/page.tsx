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
      <div className="flex items-end justify-between mb-3">
        <div>
          <h1 className="text-[24px] leading-tight tracking-tight font-bold">My reports</h1>
          <p className="text-xs text-text-muted">Everything you have reported, including anonymous reports and ones under review.</p>
        </div>
        <Link href="/issues/create" className="btn-primary-sm"><PlusCircle className="w-3.5 h-3.5" /> New</Link>
      </div>
      <div className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-2 mb-2">
        {FILTERS.map((s) => (
          <button key={s || 'all'} onClick={() => setStatus(s)} aria-pressed={status === s}
            className={cn('flex-shrink-0 px-2.5 py-1 rounded-full text-xs border', status === s ? 'border-civic-400/50 bg-civic-400/10 text-civic-300' : 'border-border-default text-text-secondary hover:text-text-primary')}>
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
