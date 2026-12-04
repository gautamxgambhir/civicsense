import type { Session, User } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Profile } from '@/lib/types';
import { signOut as authSignOut } from '~/lib/auth';
import { fetchProfile } from '~/lib/data';
import { clearDraft } from '~/lib/draft';
import { keys } from '~/lib/query';
import { supabase } from '~/lib/supabase';

interface AuthValue {
  /** false until the stored session has been read */
  ready: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  refreshProfile: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => mounted && setSession(data.session))
      .catch(() => undefined)
      .finally(() => mounted && setReady(true));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setReady(true);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const user = session?.user ?? null;
  const profileQuery = useQuery({
    queryKey: keys.profile(user?.id ?? 'none'),
    queryFn: () => fetchProfile(user!.id),
    enabled: Boolean(user),
    staleTime: 5 * 60_000,
  });

  const value = useMemo<AuthValue>(
    () => ({
      ready,
      session,
      user,
      profile: user ? profileQuery.data ?? null : null,
      refreshProfile: () => void profileQuery.refetch(),
      signOut: async () => {
        await authSignOut();
        // Nothing of the previous account stays on the phone.
        await clearDraft();
        queryClient.clear();
      },
    }),
    [ready, session, user, profileQuery, queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
