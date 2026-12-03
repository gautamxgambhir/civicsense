import type { Metadata } from 'next';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { AdminConsole } from '@/components/authority/AdminConsole';
import { requireRole } from '@/lib/server/guards';

export const metadata: Metadata = { title: 'Moderation' };
export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const profile = await requireRole(['moderator', 'admin'], '/admin');
  if (!profile) {
    return (
      <CommunityLayout>
        <div className="py-12 text-center">
          <h1 className="text-[24px] leading-tight tracking-tight font-bold">Not available</h1>
          <p className="text-[14px] text-text-muted mt-2 max-w-md mx-auto">Moderation is for CivicSense moderators and admins. An admin can give your account the moderator role from Moderation, under People and roles.</p>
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
