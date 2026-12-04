import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useAuth } from '~/components/providers/AuthProvider';
import { useToast } from '~/components/ui/Toast';
import { setInteraction, type Toggle } from '~/lib/data';
import { friendlyError } from '~/lib/errors';
import { tap } from '~/lib/feedback';

/**
 * Support, follow and save toggles. The change shows at once and is undone if
 * the server refuses it. Signed-out people are sent to sign in first.
 */
export function useInteraction(table: Toggle, reportId: string, initialOn: boolean, initialCount = 0) {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [on, setOn] = useState(initialOn);
  const [count, setCount] = useState(initialCount);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setOn(initialOn);
    setCount(initialCount);
  }, [initialOn, initialCount]);

  async function toggle() {
    if (!user) {
      router.push({ pathname: '/auth/sign-in', params: { next: `/issue/${reportId}` } });
      return;
    }
    if (busy) return;
    const next = !on;
    tap();
    setOn(next);
    setCount((c) => Math.max(0, c + (next ? 1 : -1)));
    setBusy(true);
    try {
      await setInteraction(table, reportId, user.id, next);
      void queryClient.invalidateQueries({ queryKey: ['interactions', reportId] });
      if (table === 'report_follows') toast(next ? 'Following. You will get updates on this report.' : 'Stopped following this report.');
      if (table === 'saved_reports' && next) toast('Saved to your profile.');
    } catch (err) {
      setOn(!next);
      setCount((c) => Math.max(0, c + (next ? -1 : 1)));
      toast(friendlyError(err, 'Could not update. Try again.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  return { on, count, busy, toggle };
}
