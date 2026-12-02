'use client';

import { useState } from 'react';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { PagedList } from '@/components/report/PagedList';
import { EmptyState } from '@/components/ui/primitives';
import { fetchListOf } from '@/lib/data/client';
import { cn } from '@/lib/format';

const TABS = [
  { id: 'saved_reports', label: 'Saved', empty: 'Nothing saved yet', body: 'Use the bookmark on any report to keep it here.' },
  { id: 'report_supports', label: 'Supported', empty: 'You haven’t supported any reports yet', body: 'Supporting a report shows the authority how many people are affected.' },
  { id: 'report_follows', label: 'Following', empty: 'You aren’t following any reports', body: 'Follow a report to get notified when its status changes.' },
] as const;

export default function SavedPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('saved_reports');
  const t = TABS.find((x) => x.id === tab)!;
  return (
    <CommunityLayout>
      <h1 className="text-[24px] leading-tight tracking-tight font-bold mb-3">Your lists</h1>
      <div className="flex gap-0.5 card p-1 mb-3" role="tablist">
        {TABS.map((x) => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}
            className={cn('flex-1 py-1.5 rounded text-sm font-medium', tab === x.id ? 'bg-base-700 text-text-primary' : 'text-text-muted hover:text-text-secondary')}>{x.label}</button>
        ))}
      </div>
      <PagedList deps={[tab]} fetchPage={(o, l) => fetchListOf(tab, o, l)} empty={<EmptyState title={t.empty} body={t.body} />} />
    </CommunityLayout>
  );
}
