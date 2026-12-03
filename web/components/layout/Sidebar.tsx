'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Bell, Bookmark, Building2, ChevronDown, Compass, FileText, Home, Map, Navigation, Plus, Shield, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/format';
import { fetchModerationCounts } from '@/lib/data/client';
import { useAuth } from '@/components/providers/AuthProvider';
import { useCategories } from '@/components/providers/CategoriesProvider';
import { CategoryIcon } from '@/components/ui/CategoryIcon';

const DISCOVER = [
  { label: 'Home', href: '/', icon: Home, exact: true },
  { label: 'Near you', href: '/near-you', icon: Navigation },
  { label: 'Explore', href: '/explore', icon: Compass },
  { label: 'Map', href: '/map', icon: Map },
];
const YOURS = [
  { label: 'My reports', href: '/my-reports', icon: FileText },
  { label: 'Saved & following', href: '/saved', icon: Bookmark },
  { label: 'Notifications', href: '/notifications', icon: Bell },
];
const CATS_KEY = 'civicsense:sidebar-categories';

function useActive() {
  const pathname = usePathname();
  return (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));
}

function NavItem({ href, icon: Icon, label, active, badge, badgeTone = 'alert' }: { href: string; icon: LucideIcon; label: string; active: boolean; badge?: number; badgeTone?: 'alert' | 'pending' }) {
  return (
    <Link href={href} aria-current={active ? 'page' : undefined}
      className={cn('group flex items-center gap-3 h-9 px-3 rounded-md text-[15px] transition-colors',
        active ? 'bg-civic-50 text-civic-400 font-semibold' : 'text-text-primary font-medium hover:bg-base-750')}>
      <Icon className={cn('w-5 h-5 flex-shrink-0', active ? 'text-civic-400' : 'text-text-secondary')} strokeWidth={active ? 2.25 : 1.85} />
      <span className="truncate">{label}</span>
      {badge ? (
        <span className={cn('ml-auto min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold leading-5 text-center tabular-nums',
          badgeTone === 'alert' ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300')}>
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </Link>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="px-3 mb-1.5 text-[14px] font-semibold text-text-primary">{children}</h2>;
}

/** Items waiting in the moderation queue, for moderators and admins only. Refreshes every minute. */
function useModerationCount(enabled: boolean) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = () => fetchModerationCounts().then((c) => alive && setCount(c.total)).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [enabled]);
  return count;
}

/** The category list, highlighting the category the feed is filtered by. */
function CategoryLinks() {
  const { categories } = useCategories();
  const pathname = usePathname();
  const params = useSearchParams();
  const current = pathname === '/explore' ? params.get('category') : null;
  return (
    <>
      {categories.map((c) => {
        const active = current === c.slug;
        return (
          <Link key={c.slug} href={active ? '/explore' : `/explore?category=${c.slug}`} aria-current={active ? 'page' : undefined}
            className={cn('group flex items-center gap-3 h-[27px] px-3 rounded-md text-[13px]',
              active ? 'bg-civic-50 text-civic-400 font-semibold' : 'text-text-secondary hover:bg-base-750 hover:text-text-primary')}>
            <CategoryIcon icon={c.icon} className={cn('w-[17px] h-[17px]', active ? 'text-civic-400' : 'text-text-muted group-hover:text-civic-400')} />
            <span className="truncate">{c.name}</span>
          </Link>
        );
      })}
    </>
  );
}

/**
 * Full-height white rail with the skyline illustration at its foot
 * (public/brand/sidebar-skyline.png, transparent background).
 */
export function Sidebar() {
  const isActive = useActive();
  const { user, profile, unread } = useAuth();
  const { categories } = useCategories();
  const isMod = profile?.role === 'moderator' || profile?.role === 'admin';
  const modCount = useModerationCount(Boolean(isMod));

  // Categories can be folded away; the choice is remembered on this device.
  const [catsOpen, setCatsOpen] = useState(true);
  const catsRef = useRef<HTMLDivElement>(null);
  // Folded categories leave the tab order too (React 18 has no inert prop, so set the property)
  useEffect(() => { if (catsRef.current) catsRef.current.inert = !catsOpen; }, [catsOpen]);
  useEffect(() => {
    try { if (localStorage.getItem(CATS_KEY) === 'closed') setCatsOpen(false); } catch { /* private mode */ }
  }, []);
  function toggleCats() {
    setCatsOpen((open) => {
      try { localStorage.setItem(CATS_KEY, open ? 'closed' : 'open'); } catch { /* private mode */ }
      return !open;
    });
  }

  return (
    <aside className="hidden lg:flex flex-col w-[240px] flex-shrink-0 sticky top-[62px] h-[calc(100vh-62px)] bg-base-800 border-r border-border-default" aria-label="Primary">
      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto scrollbar-hide px-4 pt-4 pb-4 space-y-4">
        <nav className="space-y-0.5" aria-label="Discover">
          {DISCOVER.map((n) => <NavItem key={n.href} {...n} active={isActive(n.href, n.exact)} />)}
        </nav>

        {user && (
          <div>
            <SectionHeading>Your activity</SectionHeading>
            <nav className="space-y-0.5" aria-label="Your activity">
              {YOURS.map((n) => <NavItem key={n.href} {...n} active={isActive(n.href)} badge={n.href === '/notifications' ? unread : undefined} />)}
              {isMod && <NavItem href="/admin" icon={Shield} label="Moderation" active={isActive('/admin')} badge={modCount} badgeTone="pending" />}
              <Link href="/issues/create" className="flex items-center gap-3 h-9 px-3 rounded-md text-[15px] font-medium text-civic-400 hover:bg-civic-50">
                <Plus className="w-5 h-5" strokeWidth={2.25} /> Report an issue
              </Link>
            </nav>
          </div>
        )}

        {categories.length > 0 && (
          <div className="pt-4 border-t border-border-subtle">
            <button type="button" onClick={toggleCats} aria-expanded={catsOpen} aria-controls="sidebar-categories"
              className="w-full flex items-center justify-between h-8 px-3 -mt-1 mb-1 rounded-md text-[14px] font-semibold text-text-primary hover:bg-base-750">
              Categories
              <ChevronDown className={cn('w-4 h-4 text-text-muted transition-transform duration-200', !catsOpen && '-rotate-90')} aria-hidden />
            </button>
            {/* Folds by animating the row height */}
            <div id="sidebar-categories" className={cn('grid transition-[grid-template-rows] duration-200 ease-out', catsOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
              <div ref={catsRef} className="overflow-hidden min-h-0">
                <Suspense fallback={null}><CategoryLinks /></Suspense>
              </div>
            </div>
          </div>
        )}

        <div className="pt-4 border-t border-border-subtle">
          <Link href="/authorities" aria-current={isActive('/authorities') ? 'page' : undefined}
            className={cn('group flex items-center gap-3 h-8 px-3 rounded-md text-[13.5px]', isActive('/authorities') ? 'bg-civic-50 text-civic-400 font-semibold' : 'text-text-secondary hover:bg-base-750 hover:text-text-primary')}>
            <Building2 className="w-[17px] h-[17px] text-text-muted group-hover:text-civic-400" /> Authority registry
          </Link>
        </div>
      </div>

      <div aria-hidden className="sidebar-skyline flex-shrink-0 h-[84px] -mt-4 pointer-events-none" />
    </aside>
  );
}

export function MobileNav() {
  const isActive = useActive();
  const { unread } = useAuth();
  const items = [
    { label: 'Feed', href: '/', icon: Home, exact: true },
    { label: 'Near you', href: '/near-you', icon: Navigation },
    { label: 'Report', href: '/issues/create', icon: Plus, special: true },
    { label: 'Map', href: '/map', icon: Map },
    { label: 'Alerts', href: '/notifications', icon: Bell },
  ];
  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-base-800/95 backdrop-blur-md border-t border-border-default pb-[env(safe-area-inset-bottom)]" aria-label="Primary">
      <div className="flex items-stretch justify-around h-16">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href, item.exact);
          if (item.special) {
            return (
              <Link key={item.href} href={item.href} className="flex items-center justify-center" aria-label="Report an issue">
                <span className="w-12 h-12 rounded-full bg-civic-400 text-accent-fg flex items-center justify-center shadow-pop"><Icon className="w-6 h-6" strokeWidth={2.5} /></span>
              </Link>
            );
          }
          return (
            <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} className="relative flex flex-col items-center justify-center gap-1 min-w-[60px]">
              <span className={cn('flex items-center justify-center w-14 h-8 rounded-full transition-colors', active && 'bg-civic-50')}>
                <Icon className={cn('w-5 h-5', active ? 'text-civic-400' : 'text-text-muted')} />
              </span>
              <span className={cn('text-[11px] leading-none', active ? 'text-text-primary font-semibold' : 'text-text-muted font-medium')}>{item.label}</span>
              {item.href === '/notifications' && unread > 0 && <span className="absolute top-2 right-3 w-2 h-2 rounded-full bg-red-600 ring-2 ring-base-800" aria-hidden />}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
