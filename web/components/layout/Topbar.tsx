'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Bell, FileText, LogOut, Plus, Search, Settings, Shield, User, X } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { Avatar } from '@/components/ui/primitives';
import { Logo } from './Logo';

export function Topbar() {
  const { user, profile, loading, unread, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [mobileSearch, setMobileSearch] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => setMenu(false), [pathname]);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && setMenu(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/explore?q=${encodeURIComponent(term)}` : '/explore');
    setMobileSearch(false);
  }

  const isMod = profile && (profile.role === 'moderator' || profile.role === 'admin');

  const searchInput = (autoFocus?: boolean) => (
    <form onSubmit={submit} role="search" className="relative w-full">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" aria-hidden />
      <input
        autoFocus={autoFocus}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search reports, localities, cities"
        aria-label="Search reports"
        className="input pl-9 bg-base-700/60 border-transparent hover:border-border-default focus:bg-base-800"
      />
    </form>
  );

  return (
    <header className="sticky top-0 z-50 bg-base-800/85 backdrop-blur-md border-b border-border-default">
      <div className="flex items-center h-14 px-4 lg:px-6 gap-4 max-w-[1440px] mx-auto">
        <Logo />
        <div className="flex-1 max-w-lg hidden md:block ml-4">{searchInput()}</div>
        <div className="flex-1" />

        <div className="flex items-center gap-1">
          <button className="md:hidden inline-flex items-center justify-center w-8 h-8 rounded-md text-text-muted hover:bg-base-750" aria-label="Search" onClick={() => setMobileSearch((v) => !v)}>
            <Search className="w-4 h-4" />
          </button>
          <ThemeToggle />

          {loading ? (
            <span className="w-8 h-8 rounded-full bg-base-700 animate-pulse ml-1" aria-hidden />
          ) : user ? (
            <>
              <Link href="/notifications" className="relative inline-flex items-center justify-center w-8 h-8 rounded-md text-text-muted hover:text-text-primary hover:bg-base-750" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
                <Bell className="w-4 h-4" />
                {unread > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-semibold leading-4 text-center ring-2 ring-base-800">
                    {unread > 99 ? '99+' : unread}
                  </span>
                )}
              </Link>
              <Link href="/issues/create" className="hidden sm:inline-flex btn-primary-sm ml-2">
                <Plus className="w-4 h-4" /> New report
              </Link>
              <div className="relative ml-2" ref={menuRef}>
                <button onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-haspopup="menu" className="flex rounded-full ring-offset-2 ring-offset-base-800 hover:ring-2 hover:ring-border-strong" aria-label="Account menu">
                  <Avatar name={profile?.display_name ?? user.email} url={profile?.avatar_url} size={32} />
                </button>
                {menu && (
                  <div role="menu" className="absolute right-0 mt-2 w-60 card shadow-pop py-1.5 text-sm">
                    <div className="px-3.5 py-2.5 border-b border-border-subtle mb-1">
                      <div className="font-medium truncate">{profile?.display_name ?? 'Your account'}</div>
                      <div className="text-xs text-text-muted truncate">{user.email}</div>
                      {profile && profile.role !== 'citizen' && (
                        <span className="inline-block mt-1.5 text-[11px] font-medium px-1.5 py-0.5 rounded bg-base-700 text-text-secondary capitalize">{profile.role}</span>
                      )}
                    </div>
                    {profile && <MenuLink href={`/profile/${profile.username}`} icon={User}>Your profile</MenuLink>}
                    <MenuLink href="/my-reports" icon={FileText}>My reports</MenuLink>
                    <MenuLink href="/settings" icon={Settings}>Settings</MenuLink>
                    {isMod && <div className="my-1 border-t border-border-subtle" />}
                    {isMod && <MenuLink href="/admin" icon={Shield}>Moderation</MenuLink>}
                    <div className="my-1 border-t border-border-subtle" />
                    <button
                      role="menuitem"
                      onClick={async () => {
                        await signOut();
                        router.push('/');
                        router.refresh();
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-text-secondary hover:bg-base-750 hover:text-text-primary"
                    >
                      <LogOut className="w-4 h-4" /> Sign out
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2 ml-1">
              <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="btn-ghost-sm">Sign in</Link>
              <Link href="/signup" className="btn-primary-sm">Create account</Link>
            </div>
          )}
        </div>
      </div>
      {mobileSearch && (
        <div className="md:hidden px-4 pb-3 flex items-center gap-2">
          {searchInput(true)}
          <button className="btn-ghost-sm px-2" onClick={() => setMobileSearch(false)} aria-label="Close search"><X className="w-4 h-4" /></button>
        </div>
      )}
    </header>
  );
}

function MenuLink({ href, icon: Icon, children }: { href: string; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <Link role="menuitem" href={href} className="flex items-center gap-2.5 px-3.5 py-2 text-text-secondary hover:bg-base-750 hover:text-text-primary">
      <Icon className="w-4 h-4" /> {children}
    </Link>
  );
}
