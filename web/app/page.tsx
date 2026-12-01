import { Suspense } from 'react';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { RightRail } from '@/components/layout/RightRail';
import { Feed } from '@/components/feed/Feed';
import { FeedSkeleton } from '@/components/ui/primitives';

export default function HomePage() {
  return (
    <CommunityLayout right={<RightRail />}>
      <Suspense fallback={<FeedSkeleton />}>
        <Feed heading="Community feed" subheading="Civic issues reported by people across India" />
      </Suspense>
    </CommunityLayout>
  );
}
