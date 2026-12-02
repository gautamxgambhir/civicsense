'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Bell, FileText, LogOut, Plus, Search, Settings, Shield, User, X } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { Avatar } from '@/components/ui/primitives';
import { Logo } from './Logo';

const iconBtn = 'relative inline-flex items-center justify-center w-9 h-9 rounded-full text-text-secondary hover:text-text-primary hover:bg-base-750';

/**
 * White bar across the full width. The logo block is as wide as the sidebar, and the rest
 * sits in the same centred container as the page content, so the search field lines up
 * with the feed and the buttons line up with the right-hand column.
 */
export function Topbar() {
  const { user, profile, loading, unread, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [mobileSearch, setMobileSearch] = useState(false);
  const [menu, setMenu] = useState(false);
  const [shortcut, setShortcut] = useState<string[] | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => setMenu(false), [pathname]);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && setMenu(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false);
      // Ctrl/Cmd+K, or "/" when not typing, jumps to search
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        if (!searchRef.current || searchRef.current.offsetParent === null) return;
        e.preventDefault();
        searchRef.current.focus();
        searchRef.current.select();
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    setShortcut(/Mac|iPhone|iPad/.test(navigator.platform) ? ['⌘', 'K'] : ['Ctrl', 'K']);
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
    searchRef.current?.blur();
  }

  const isMod = profile && (profile.role === 'moderator' || profile.role === 'admin');

  const searchInput = (opts: { autoFocus?: boolean; desktop?: boolean }) => (
    <form onSubmit={submit} role="search" className="relative w-full group">
      <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-text-muted pointer-events-none" aria-hidden />
      <input
        ref={opts.desktop ? searchRef : undefined}
        autoFocus={opts.autoFocus}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search reports, localities, cities…"
        aria-label="Search reports"
        aria-keyshortcuts={opts.desktop ? 'Control+K Meta+K /' : undefined}
        className="input h-10 rounded-full pl-11 pr-20 bg-base-700 border-border-subtle hover:border-border-default focus:bg-base-800 text-[14px] placeholder:text-text-muted"
      />
      {opts.desktop && shortcut && !q && (
        <span className="kbd absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none group-focus-within:hidden" aria-hidden>
          {shortcut.map((k) => <span key={k}>{k}</span>)}
        </span>
      )}
    </form>
  );

  return (
    <header className="sticky top-0 z-50 h-[62px] bg-base-800/95 backdrop-blur-md border-b border-border-default">
      <div className="h-full flex items-center">
        <div className="h-full flex items-center pl-4 sm:pl-6 lg:pl-7 lg:w-[240px] flex-shrink-0"><Logo /></div>
        <div className="flex-1 min-w-0 h-full">
          <div className="mx-auto max-w-[1200px] h-full px-4 sm:px-5 flex items-center gap-2">
            <div className="hidden md:block flex-1 max-w-[540px]">{searchInput({ desktop: true })}</div>
            <div className="flex-1" />

            <button className={`md:hidden ${iconBtn}`} aria-label="Search" aria-expanded={mobileSearch} onClick={() => setMobileSearch((v) => !v)}>
              <Search className="w-[18px] h-[18px]" />
            </button>
            <ThemeToggle />

            {loading ? (
              <span className="w-8 h-8 rounded-full bg-base-700 animate-pulse ml-1" aria-hidden />
            ) : user ? (
              <>
                <Link href="/notifications" className={iconBtn} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
                  <Bell className="w-[18px] h-[18px]" />
                  {unread > 0 && (
                    <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold leading-4 text-center ring-2 ring-base-800">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  )}
                </Link>
                <Link href="/issues/create" className="hidden sm:inline-flex btn-primary-sm ml-1.5">
                  <Plus className="w-4 h-4" strokeWidth={2.5} /> Report an issue
                </Link>
                <div className="relative ml-1.5" ref={menuRef}>
                  <button onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-haspopup="menu" className="flex rounded-full ring-offset-2 ring-offset-base-800 hover:ring-2 hover:ring-border-strong" aria-label="Account menu">
                    <Avatar name={profile?.display_name ?? user.email} url={profile?.avatar_url} size={32} />
                  </button>
                  {menu && (
                    <div role="menu" className="absolute right-0 mt-2 w-60 card shadow-pop p-1.5 text-[14px]">
                      <div className="px-3 py-2.5 border-b border-border-subtle mb-1">
                        <div className="font-semibold truncate">{profile?.display_name ?? 'Your account'}</div>
                        <div className="text-[12.5px] text-text-muted truncate">{user.email}</div>
                        {profile && profile.role !== 'citizen' && (
                          <span className="inline-block mt-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-civic-50 text-civic-300 capitalize">{profile.role}</span>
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
                        className="w-full flex items-center gap-2.5 px-3 h-9 rounded-md text-left text-text-secondary hover:bg-base-750 hover:text-text-primary"
                      >
                        <LogOut className="w-4 h-4" /> Sign out
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="btn-ghost-sm text-[14px] hidden sm:inline-flex">Sign in</Link>
                <Link href="/signup" className="btn-primary-sm text-[14px] hidden sm:inline-flex ml-1">Create account</Link>
                {/* Phones get one button; the sign-in page links to sign-up */}
                <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="btn-primary-sm sm:hidden ml-1">Sign in</Link>
              </>
            )}
          </div>
        </div>
      </div>
      {mobileSearch && (
        <div className="md:hidden absolute inset-x-0 top-full bg-base-800 border-b border-border-default px-4 py-3 flex items-center gap-2">
          {searchInput({ autoFocus: true })}
          <button className={iconBtn} onClick={() => setMobileSearch(false)} aria-label="Close search"><X className="w-[18px] h-[18px]" /></button>
        </div>
      )}
    </header>
  );
}

function MenuLink({ href, icon: Icon, children }: { href: string; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <Link role="menuitem" href={href} className="flex items-center gap-2.5 px-3 h-9 rounded-md text-text-secondary hover:bg-base-750 hover:text-text-primary">
      <Icon className="w-4 h-4" /> {children}
    </Link>
  );
}
