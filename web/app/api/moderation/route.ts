import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { ApiError, dbErrorToApi, jsonError, parseBody, requireUser } from '@/lib/server/api';
import { createServiceClient } from '@/lib/supabase/server';

const Body = z.object({
  targetType: z.enum(['report', 'comment']),
  targetId: z.string().uuid(),
  state: z.enum(['visible', 'hidden', 'removed']),
  reason: z.string().trim().max(500).nullish(),
});

const COPY = {
  report: {
    visible: { title: 'Your report is now public', body: (t: string) => `A moderator checked “${t}” and published it to the feed.` },
    hidden: { title: 'Your report was hidden', body: (t: string, r: string) => `A moderator hid “${t}” from the public feed. Reason: ${r}` },
    removed: { title: 'Your report was removed', body: (t: string, r: string) => `A moderator removed “${t}”. Reason: ${r}` },
  },
  comment: {
    visible: { title: 'Your comment is now public', body: () => 'A moderator checked your comment and published it.' },
    hidden: { title: 'Your comment was hidden', body: (_: string, r: string) => `A moderator hid your comment. Reason: ${r}` },
    removed: { title: 'Your comment was removed', body: (_: string, r: string) => `A moderator removed your comment. Reason: ${r}` },
  },
} as const;

/**
 * A moderator's decision on a held or flagged report or comment, followed by a
 * notification to its author. The decision runs as the moderator, so the database
 * checks the role itself and records the moderator in the audit log. Notifications
 * can only be written by the server, which is why this is an API route.
 */
export async function POST(req: NextRequest) {
  try {
    const { supabase, user, profile } = await requireUser();
    if (!profile || !['moderator', 'admin'].includes(profile.role)) throw new ApiError('Only moderators can review content.', 403, 'forbidden');
    const body = await parseBody(req, Body);
    const reason = body.reason?.trim() || null;
    if (body.state !== 'visible' && !reason) throw new ApiError('Add a reason. The author will see it.', 422, 'validation');

    const { error } = await supabase.rpc('moderate_content', {
      p_target_type: body.targetType, p_target_id: body.targetId, p_state: body.state, p_reason: reason,
    });
    if (error) throw dbErrorToApi(error);

    // Tell the author. A failure here must not undo the decision, so it is logged and swallowed.
    try {
      const svc = createServiceClient();
      let authorId: string | null = null;
      let reportId: string | null = null;
      let title = '';
      if (body.targetType === 'report') {
        const { data } = await svc.from('reports').select('reporter_id, title').eq('id', body.targetId).maybeSingle();
        authorId = (data?.reporter_id as string | null) ?? null;
        reportId = body.targetId;
        title = (data?.title as string | undefined) ?? 'your report';
      } else {
        const { data } = await svc.from('comments').select('author_id, report_id').eq('id', body.targetId).maybeSingle();
        authorId = (data?.author_id as string | null) ?? null;
        reportId = (data?.report_id as string | null) ?? null;
      }
      if (authorId && authorId !== user.id) {
        const copy = COPY[body.targetType][body.state];
        await svc.from('notifications').insert({
          user_id: authorId, type: 'moderation', report_id: reportId, actor_id: user.id,
          title: copy.title, body: copy.body(title, reason ?? ''),
        });
      }
    } catch (err) {
      console.error('[moderation] author notification failed', err);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
