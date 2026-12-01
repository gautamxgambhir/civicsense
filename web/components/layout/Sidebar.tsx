'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Bookmark, Building2, Compass, FileText, Home, Map, Navigation, Plus } from 'lucide-react';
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

function NavItem({ href, icon: Icon, label, active, badge }: { href: string; icon: React.ComponentType<{ className?: string }>; label: string; active: boolean; badge?: number }) {
  return (
    <Link href={href} aria-current={active ? 'page' : undefined}
      className={cn('group flex items-center gap-3 h-9 px-3 rounded-md text-sm transition-colors',
        active ? 'bg-base-800 text-text-primary font-medium shadow-card ring-1 ring-border-default' : 'text-text-secondary hover:bg-base-750 hover:text-text-primary')}>
      <Icon className={cn('w-4 h-4', active ? 'text-civic-400' : 'text-text-muted group-hover:text-text-secondary')} />
      <span className="truncate">{label}</span>
      {badge ? <span className="ml-auto text-[11px] font-semibold tabular-nums text-text-muted">{badge > 99 ? '99+' : badge}</span> : null}
    </Link>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="px-3 mb-1.5 text-xs font-medium text-text-muted">{children}</div>;
}

export function Sidebar() {
  const isActive = useActive();
  const { user, unread } = useAuth();
  const { categories } = useCategories();

  return (
    <aside className="w-60 flex-shrink-0 hidden lg:block" aria-label="Primary">
      <div className="sticky top-[4.5rem] max-h-[calc(100vh-5.5rem)] overflow-y-auto pb-6 scrollbar-hide space-y-6">
        <nav className="space-y-0.5">
          {DISCOVER.map((n) => <NavItem key={n.href} {...n} active={isActive(n.href, n.exact)} />)}
        </nav>

        {user && (
          <div>
            <SectionLabel>Your activity</SectionLabel>
            <nav className="space-y-0.5">
              {YOURS.map((n) => <NavItem key={n.href} {...n} active={isActive(n.href)} badge={n.href === '/notifications' ? unread : undefined} />)}
            </nav>
          </div>
        )}

        {categories.length > 0 && (
          <div>
            <SectionLabel>Categories</SectionLabel>
            <div className="space-y-0.5">
              {categories.map((c) => (
                <Link key={c.slug} href={`/explore?category=${c.slug}`} className="group flex items-center gap-3 h-8 px-3 rounded-md text-[13px] text-text-secondary hover:bg-base-750 hover:text-text-primary">
                  <CategoryIcon icon={c.icon} className="w-4 h-4 text-text-muted group-hover:text-text-secondary" />
                  <span className="truncate">{c.name}</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        <div>
          <SectionLabel>About</SectionLabel>
          <nav className="space-y-0.5">
            <NavItem href="/authorities" icon={Building2} label="Authority registry" active={isActive('/authorities')} />
          </nav>
        </div>
      </div>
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
      <div className="flex items-stretch justify-around h-14">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href, item.exact);
          if (item.special) {
            return (
              <Link key={item.href} href={item.href} className="flex items-center justify-center" aria-label="Report an issue">
                <span className="w-10 h-10 rounded-full bg-civic-400 text-accent-fg flex items-center justify-center shadow-pop"><Icon className="w-5 h-5" /></span>
              </Link>
            );
          }
          return (
            <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} className="relative flex flex-col items-center justify-center gap-0.5 min-w-[56px]">
              <Icon className={cn('w-5 h-5', active ? 'text-civic-400' : 'text-text-muted')} />
              <span className={cn('text-[10px] font-medium', active ? 'text-text-primary' : 'text-text-muted')}>{item.label}</span>
              {item.href === '/notifications' && unread > 0 && <span className="absolute top-2 right-4 w-2 h-2 rounded-full bg-red-500" aria-hidden />}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
