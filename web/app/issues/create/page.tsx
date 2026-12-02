import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { ReportComposer } from '@/components/report/ReportComposer';
import { getSessionContext } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Report an issue' };
export const dynamic = 'force-dynamic';

export default async function CreateReportPage() {
  const { user } = await getSessionContext().catch(() => ({ user: null }));
  if (!user) redirect('/login?next=/issues/create');
  return (
    <CommunityLayout>
      <div className="mb-4">
        <h1 className="text-[24px] leading-tight tracking-tight font-bold">Report a civic issue</h1>
        <p className="text-xs text-text-muted mt-0.5">Takes about two minutes. CivicSense routes it to the responsible authority and tracks it publicly.</p>
      </div>
      <ReportComposer />
    </CommunityLayout>
  );
}
