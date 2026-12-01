import { Suspense } from 'react';
import { Topbar } from './Topbar';
import { MobileNav, Sidebar } from './Sidebar';
import { BackendNotice } from './BackendNotice';
import { cn } from '@/lib/format';

export function CommunityLayout({ children, right, wide }: { children: React.ReactNode; right?: React.ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-screen bg-base-900 text-text-primary">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] btn-primary-sm">Skip to content</a>
      <Suspense fallback={<div className="h-14 border-b border-border-default bg-base-800" />}>
        <Topbar />
      </Suspense>
      <BackendNotice />
      <div className="max-w-[1440px] mx-auto px-4 lg:px-6 py-5 lg:py-6 flex gap-8">
        <Sidebar />
        <main id="main" className={cn('flex-1 min-w-0', wide ? '' : right ? 'max-w-[680px]' : 'max-w-3xl')}>
          {children}
        </main>
        {right && (
          <aside className="w-80 flex-shrink-0 hidden xl:block" aria-label="Community context">
            <div className="sticky top-[4.5rem] space-y-4">{right}</div>
          </aside>
        )}
      </div>
      <MobileNav />
      <div className="lg:hidden h-16" aria-hidden />
    </div>
  );
}
