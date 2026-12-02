'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MapPin, Settings, Shield } from 'lucide-react';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { useAuth } from '@/components/providers/AuthProvider';
import { PagedList } from '@/components/report/PagedList';
import { Avatar, EmptyState, ErrorState, Spinner } from '@/components/ui/primitives';
import { fetchProfileByUsername, fetchPublicReportsBy } from '@/lib/data/client';
import { errorMessage } from '@/lib/format';
import type { Profile } from '@/lib/types';

export default function ProfilePage({ params }: { params: { username: string } }) {
  const { profile: me, loading } = useAuth();
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (params.username === 'me') {
      if (!loading) router.replace(me ? `/profile/${me.username}` : '/login?next=/profile/me');
      return;
    }
    fetchProfileByUsername(decodeURIComponent(params.username))
      .then(setProfile)
      .catch((err) => setError(errorMessage(err, 'Could not load this profile.')));
  }, [params.username, me, loading, router]);

  const isMe = me && profile && me.id === profile.id;

  return (
    <CommunityLayout>
      {error ? <ErrorState message={error} /> : profile === undefined ? (
        <div className="flex items-center gap-2 text-sm text-text-muted py-6"><Spinner /> Loading…</div>
      ) : profile === null ? (
        <EmptyState title="No such user" body="This profile doesn’t exist or was deleted." action={<Link href="/" className="btn-primary-sm">Feed</Link>} />
      ) : (
        <div className="space-y-4">
          <section className="card p-5 flex items-start gap-4">
            <Avatar name={profile.display_name} url={profile.avatar_url} size={56} />
            <div className="flex-1 min-w-0">
              <h1 className="text-[24px] leading-tight tracking-tight font-bold">{profile.display_name}</h1>
              <p className="text-xs text-text-muted">@{profile.username} · joined {new Date(profile.created_at).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</p>
              {profile.role !== 'citizen' && <p className="text-xs text-amber-700 dark:text-amber-300 mt-1 inline-flex items-center gap-1"><Shield className="w-3 h-3" /> {profile.role === 'authority' ? 'Authority officer' : profile.role === 'moderator' ? 'Moderator' : 'Administrator'}</p>}
              {profile.home_city && <p className="text-xs text-text-secondary mt-1 inline-flex items-center gap-1"><MapPin className="w-3 h-3" /> {profile.home_city}</p>}
              {profile.bio && <p className="text-sm text-text-secondary mt-2 whitespace-pre-line">{profile.bio}</p>}
            </div>
            {isMe && <Link href="/settings" className="btn-outline-sm"><Settings className="w-3.5 h-3.5" /> Edit</Link>}
          </section>
          <h2 className="text-[15px] font-semibold">Public reports</h2>
          <PagedList deps={[profile.id]} fetchPage={async (offset, limit) => (offset === 0 ? fetchPublicReportsBy(profile.id, 50) : [])}
            empty={<EmptyState title="No public reports" body={isMe ? 'Your anonymous reports are only listed in My reports.' : undefined} />} />
        </div>
      )}
    </CommunityLayout>
  );
}
