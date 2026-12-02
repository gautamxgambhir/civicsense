'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/format';

export type ThemePref = 'light' | 'dark' | 'system';
const KEY = 'civicsense:theme';

/** Runs before first paint (inlined in <head>) so the page never flashes the wrong theme. */
export const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem('${KEY}')||'light';var d=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);var c=document.documentElement.classList;c.toggle('dark',d);}catch(e){}})();`;

interface ThemeState {
  pref: ThemePref;
  resolved: 'light' | 'dark';
  setPref: (p: ThemePref) => void;
}
const Ctx = createContext<ThemeState | null>(null);

function systemDark() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>('light');
  const [resolved, setResolved] = useState<'light' | 'dark'>('light');

  const apply = useCallback((p: ThemePref) => {
    const dark = p === 'dark' || (p === 'system' && systemDark());
    document.documentElement.classList.toggle('dark', dark);
    setResolved(dark ? 'dark' : 'light');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111820' : '#ffffff');
  }, []);

  useEffect(() => {
    let p: ThemePref = 'light';
    try {
      const stored = localStorage.getItem(KEY);
      if (stored === 'light' || stored === 'dark' || stored === 'system') p = stored;
    } catch { /* ignore */ }
    setPrefState(p);
    apply(p);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      const current = (localStorage.getItem(KEY) as ThemePref | null) ?? 'light';
      if (current === 'system') apply('system');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [apply]);

  const setPref = useCallback((p: ThemePref) => {
    setPrefState(p);
    try { localStorage.setItem(KEY, p); } catch { /* ignore */ }
    apply(p);
  }, [apply]);

  return <Ctx.Provider value={{ pref, resolved, setPref }}>{children}</Ctx.Provider>;
}

export function useTheme() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}

/** Compact icon button: toggles light/dark (shift-click or long list in settings for "system"). */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolved, setPref } = useTheme();
  const next = resolved === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      onClick={() => setPref(next)}
      className={cn('inline-flex items-center justify-center w-9 h-9 rounded-full text-text-secondary hover:text-text-primary hover:bg-base-750', className)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
    >
      {resolved === 'dark' ? <Sun className="w-[19px] h-[19px]" /> : <Moon className="w-[19px] h-[19px]" />}
    </button>
  );
}

/** Segmented control for settings: Light / Dark / System. */
export function ThemeSegmented() {
  const { pref, setPref } = useTheme();
  const opts: { v: ThemePref; label: string; icon: typeof Sun }[] = [
    { v: 'light', label: 'Light', icon: Sun },
    { v: 'dark', label: 'Dark', icon: Moon },
    { v: 'system', label: 'System', icon: Monitor },
  ];
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex p-0.5 rounded-md bg-base-700 border border-border-default">
      {opts.map(({ v, label, icon: Icon }) => (
        <button key={v} type="button" role="radio" aria-checked={pref === v} onClick={() => setPref(v)}
          className={cn('inline-flex items-center gap-1.5 h-7 px-3 rounded text-[13px] font-medium',
            pref === v ? 'bg-base-800 text-text-primary shadow-card' : 'text-text-muted hover:text-text-primary')}>
          <Icon className="w-3.5 h-3.5" /> {label}
        </button>
      ))}
    </div>
  );
}
