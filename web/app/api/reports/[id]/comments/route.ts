import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { dbErrorToApi, jsonError, parseBody, requireUser, ApiError } from '@/lib/server/api';
import { CommentSchema } from '@/lib/validation/report';
import { moderateText } from '@/lib/ai/tasks';
import { decideModeration, heuristicSpamSignal } from '@/lib/domain/moderation';
import { createServiceClient } from '@/lib/supabase/server';
import { recordAnalysis } from '@/lib/server/ai-audit';
import { hasAI } from '@/lib/env.server';

export const runtime = 'nodejs';

/**
 * Comments are inserted as the user (RLS + rate-limit trigger apply). AI moderation
 * runs first with a short timeout; failures never block posting. High-confidence
 * abuse/spam is held for review instead of being published.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    if (!z.string().uuid().safeParse(params.id).success) throw new ApiError('Not found.', 404, 'not_found');
    const { supabase, user } = await requireUser();
    const { body, parentId } = await parseBody(req, CommentSchema);

    let signal = heuristicSpamSignal(body);
    if (!signal && hasAI()) {
      const result = await moderateText(body, 'comment');
      if (result.ok) signal = result.data;
      if (result.ok && result.data.verdict !== 'ok') {
        await recordAnalysis(createServiceClient(), {
          task: 'comment_moderation', userId: user.id, reportId: params.id, inputSummary: { length: body.length }, result,
        });
      }
    }
    const decision = decideModeration(signal);

    const { data, error } = await supabase
      .from('comments')
      .insert({ report_id: params.id, author_id: user.id, body, parent_id: parentId ?? null })
      .select('id, report_id, author_id, parent_id, body, is_official, moderation_state, edited_at, created_at')
      .single();
    if (error) throw dbErrorToApi(error);

    if (decision.state !== 'visible') {
      await createServiceClient().from('comments').update({ moderation_state: decision.state }).eq('id', data.id);
      data.moderation_state = decision.state;
    }
    return NextResponse.json({ comment: data, held: decision.state !== 'visible' }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
