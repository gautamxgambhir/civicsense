import { Suspense } from 'react';
import type { Metadata } from 'next';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { RightRail } from '@/components/layout/RightRail';
import { Feed } from '@/components/feed/Feed';
import { FeedSkeleton } from '@/components/ui/primitives';

export const metadata: Metadata = { title: 'Near you' };

export default function NearYouPage() {
  return (
    <CommunityLayout right={<RightRail />}>
      <Suspense fallback={<FeedSkeleton />}>
        <Feed defaultTab="nearby" heading="Near you" subheading="Reports around your area, closest first" />
      </Suspense>
    </CommunityLayout>
  );
}
