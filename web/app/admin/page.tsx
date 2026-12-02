import type { Metadata } from 'next';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { AdminConsole } from '@/components/authority/AdminConsole';
import { requireRole } from '@/lib/server/guards';

export const metadata: Metadata = { title: 'Moderation & admin' };
export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const profile = await requireRole(['moderator', 'admin'], '/admin');
  if (!profile) {
    return (
      <CommunityLayout>
        <div className="py-12 text-center">
          <h1 className="text-[24px] leading-tight tracking-tight font-bold">Not available</h1>
          <p className="text-sm text-text-muted mt-2">This area is for CivicSense moderators and administrators.</p>
        </div>
      </CommunityLayout>
    );
  }
  return (
    <CommunityLayout wide>
      <div className="max-w-5xl"><AdminConsole isAdmin={profile.role === 'admin'} /></div>
    </CommunityLayout>
  );
}
