'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { setInteraction } from '@/lib/data/client';
import { errorMessage } from '@/lib/format';
import { useAuth } from '@/components/providers/AuthProvider';

type Kind = 'report_supports' | 'report_follows' | 'saved_reports';

/** Optimistic toggle for support / follow / save, persisted via RLS-protected tables. */
export function useInteraction(kind: Kind, reportId: string, initial: boolean, initialCount?: number) {
  const { user } = useAuth();
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [count, setCount] = useState(initialCount ?? 0);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    if (busy) return;
    const next = !on;
    setBusy(true);
    setOn(next);
    setCount((c) => Math.max(0, c + (next ? 1 : -1)));
    try {
      await setInteraction(kind, reportId, user.id, next);
      if (kind === 'saved_reports') toast.success(next ? 'Saved' : 'Removed from saved');
      if (kind === 'report_follows') toast.success(next ? 'Following. You will get updates.' : 'Unfollowed');
    } catch (err) {
      setOn(!next);
      setCount((c) => Math.max(0, c + (next ? -1 : 1)));
      toast.error(errorMessage(err, 'Could not update. Please try again.'));
    } finally {
      setBusy(false);
    }
  }
  return { on, count, busy, toggle };
}
