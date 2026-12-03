import { Suspense } from 'react';
import { Topbar } from './Topbar';
import { MobileNav, Sidebar } from './Sidebar';
import { BackendNotice } from './BackendNotice';
import { cn } from '@/lib/format';

/**
 * App shell: full-width top bar, a full-height white sidebar on wide screens, and the page
 * content in a centred container (feed column plus an optional right-hand column).
 */
export function CommunityLayout({ children, right, wide }: { children: React.ReactNode; right?: React.ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-screen bg-base-900 text-text-primary">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] btn-primary-sm">Skip to content</a>
      <Suspense fallback={<div className="h-[62px] border-b border-border-default bg-base-800" />}>
        <Topbar />
      </Suspense>
      <BackendNotice />
      <div className="lg:flex">
        <Sidebar />
        <div className="flex-1 min-w-0">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-5 py-4 sm:py-5 flex gap-5">
            <main id="main" className={cn('flex-1 min-w-0', wide ? '' : right ? 'max-w-[760px]' : 'max-w-3xl')}>
              {children}
            </main>
            {right && (
              <aside className="w-[350px] min-[1400px]:w-[380px] flex-shrink-0 hidden xl:block" aria-label="Community context">
                {/* Scrolls on its own, so its end is reachable without scrolling the whole feed */}
                <div className="sticky top-[82px] max-h-[calc(100vh-82px)] overflow-y-auto overscroll-contain scroll-thin space-y-4 -mx-1.5 px-1.5 pb-5">{right}</div>
              </aside>
            )}
          </div>
        </div>
      </div>
      <MobileNav />
      <div className="lg:hidden h-20" aria-hidden />
    </div>
  );
}
