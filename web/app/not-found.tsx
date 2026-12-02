import Link from 'next/link';
import { CommunityLayout } from '@/components/layout/CommunityLayout';

export default function NotFound() {
  return (
    <CommunityLayout>
      <div className="py-16 text-center">
        <p className="font-mono text-xs text-text-muted">404</p>
        <h1 className="text-[26px] leading-tight tracking-tight font-bold mt-2">This page doesn’t exist</h1>
        <p className="text-sm text-text-muted mt-2 max-w-sm mx-auto">The link may be wrong, or the report was withdrawn by its reporter or removed by moderators.</p>
        <div className="flex justify-center gap-2 mt-6">
          <Link href="/" className="btn-primary-sm">Back to the feed</Link>
          <Link href="/explore" className="btn-outline-sm">Search reports</Link>
        </div>
      </div>
    </CommunityLayout>
  );
}
