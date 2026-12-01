import { Suspense } from 'react';
import type { Metadata } from 'next';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { RightRail } from '@/components/layout/RightRail';
import { Feed } from '@/components/feed/Feed';
import { FeedSkeleton } from '@/components/ui/primitives';

export const metadata: Metadata = { title: 'Explore' };

export default function ExplorePage() {
  return (
    <CommunityLayout right={<RightRail />}>
      <Suspense fallback={<FeedSkeleton />}>
        <Feed showSearch heading="Explore" subheading="Search and filter every public report" />
      </Suspense>
    </CommunityLayout>
  );
}
