import 'server-only';
import { redirect } from 'next/navigation';
import { getSessionContext } from '@/lib/supabase/server';
import type { Profile, UserRole } from '@/lib/types';

/**
 * Server-side page guard. The role comes from the database row for the
 * verified session user — never from client state. Database RPCs re-check
 * every action independently.
 */
export async function requireRole(roles: UserRole[], next: string): Promise<Profile | null> {
  let ctx;
  try {
    ctx = await getSessionContext();
  } catch {
    return null;
  }
  if (!ctx.user) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (!ctx.profile || !roles.includes(ctx.profile.role) || ctx.profile.is_suspended) return null;
  return ctx.profile;
}
