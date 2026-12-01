'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabase } from '@/lib/supabase/browser';
import { SUPABASE_PROXY_ENABLED, isSupabaseConfigured } from '@/lib/env';
import { fetchUnreadCount } from '@/lib/data/client';
import type { Profile } from '@/lib/types';

interface AuthState {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  unread: number;
  backendError: string | null;
  refreshProfile: () => Promise<void>;
  refreshUnread: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [unread, setUnread] = useState(0);
  const [backendError, setBackendError] = useState<string | null>(
    isSupabaseConfigured() ? null : 'CivicSense is not connected to its database (missing configuration).'
  );
  const userRef = useRef<User | null>(null);

  const loadProfile = useCallback(async (u: User | null) => {
    if (!u) {
      setProfile(null);
      return;
    }
    const { data, error } = await getSupabase().from('profiles').select('*').eq('id', u.id).maybeSingle();
    if (error) {
      setBackendError('Could not load your profile. Some features may be unavailable.');
      return;
    }
    setProfile((data as Profile | null) ?? null);
  }, []);

  const refreshUnread = useCallback(async () => {
    if (!userRef.current) {
      setUnread(0);
      return;
    }
    try {
      setUnread(await fetchUnreadCount());
    } catch {
      /* badge is non-critical */
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = getSupabase();
    let cancelled = false;

    supabase.auth
      .getUser()
      .then(async ({ data, error }) => {
        if (cancelled) return;
        if (error && error.name !== 'AuthSessionMissingError' && !/session/i.test(error.message)) {
          setBackendError('Could not reach CivicSense servers. Check your connection.');
        }
        userRef.current = data.user ?? null;
        setUser(data.user ?? null);
        await loadProfile(data.user ?? null);
        await refreshUnread();
      })
      .finally(() => !cancelled && setLoading(false));

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user ?? null;
      if (u?.id === userRef.current?.id && u) return;
      userRef.current = u;
      setUser(u);
      loadProfile(u);
      refreshUnread();
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile, refreshUnread]);

  // Live unread badge: realtime when available, polling otherwise
  useEffect(() => {
    if (!user) return;
    const supabase = getSupabase();
    let poll: ReturnType<typeof setInterval> | null = null;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    if (!SUPABASE_PROXY_ENABLED) {
      channel = supabase
        .channel(`notifications:${user.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, () => refreshUnread())
        .subscribe((status) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            poll ??= setInterval(refreshUnread, 60_000);
          }
        });
    } else {
      poll = setInterval(refreshUnread, 60_000);
    }
    const onFocus = () => refreshUnread();
    window.addEventListener('focus', onFocus);
    return () => {
      if (poll) clearInterval(poll);
      if (channel) supabase.removeChannel(channel);
      window.removeEventListener('focus', onFocus);
    };
  }, [user, refreshUnread]);

  const value = useMemo<AuthState>(
    () => ({
      user, profile, loading, unread, backendError,
      refreshProfile: () => loadProfile(userRef.current),
      refreshUnread,
      signOut: async () => {
        await getSupabase().auth.signOut();
        userRef.current = null;
        setUser(null);
        setProfile(null);
        setUnread(0);
      },
    }),
    [user, profile, loading, unread, backendError, loadProfile, refreshUnread]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
