'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Bookmark, Building2, Compass, FileText, Home, Map, Navigation, Plus, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/format';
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

function useActive() {
  const pathname = usePathname();
  return (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));
}

function NavItem({ href, icon: Icon, label, active, badge }: { href: string; icon: LucideIcon; label: string; active: boolean; badge?: number }) {
  return (
    <Link href={href} aria-current={active ? 'page' : undefined}
      className={cn('group flex items-center gap-3 h-9 px-3 rounded-md text-[15px] transition-colors',
        active ? 'bg-civic-50 text-civic-400 font-semibold' : 'text-text-primary font-medium hover:bg-base-750')}>
      <Icon className={cn('w-5 h-5 flex-shrink-0', active ? 'text-civic-400' : 'text-text-secondary')} strokeWidth={active ? 2.25 : 1.85} />
      <span className="truncate">{label}</span>
      {badge ? <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-semibold leading-5 text-center tabular-nums">{badge > 99 ? '99+' : badge}</span> : null}
    </Link>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="px-3 mb-1.5 text-[14px] font-semibold text-text-primary">{children}</h2>;
}

/**
 * Full-height white rail. The skyline at its foot is an illustration masked to the
 * theme's teal (public/brand/sidebar-skyline.png); until that file exists it draws nothing.
 */
export function Sidebar() {
  const isActive = useActive();
  const { user, unread } = useAuth();
  const { categories } = useCategories();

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
              <Link href="/issues/create" className="flex items-center gap-3 h-9 px-3 rounded-md text-[15px] font-medium text-civic-400 hover:bg-civic-50">
                <Plus className="w-5 h-5" strokeWidth={2.25} /> Report an issue
              </Link>
            </nav>
          </div>
        )}

        {categories.length > 0 && (
          <div className="pt-4 border-t border-border-subtle">
            <SectionHeading>Categories</SectionHeading>
            <div>
              {categories.map((c) => (
                <Link key={c.slug} href={`/explore?category=${c.slug}`} className="group flex items-center gap-3 h-[27px] px-3 rounded-md text-[13px] text-text-secondary hover:bg-base-750 hover:text-text-primary">
                  <CategoryIcon icon={c.icon} className="w-[17px] h-[17px] text-text-muted group-hover:text-civic-400" />
                  <span className="truncate">{c.name}</span>
                </Link>
              ))}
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

      <div aria-hidden className="sidebar-skyline flex-shrink-0 h-[104px] -mt-6 pointer-events-none" />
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
