import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AIResult } from '@/lib/ai/gemini';

type Task = 'intake' | 'duplicate_rerank' | 'moderation' | 'resolution_check' | 'comment_moderation' | 'refine_description';

/** Persists every AI call (success or failure) so outputs can be audited and debugged. */
export async function recordAnalysis<T>(
  service: SupabaseClient,
  args: { task: Task; userId: string | null; reportId?: string | null; inputSummary: Record<string, unknown>; result: AIResult<T> }
): Promise<string | null> {
  const { result } = args;
  const { data, error } = await service
    .from('report_ai_analyses')
    .insert({
      task: args.task,
      user_id: args.userId,
      report_id: args.reportId ?? null,
      provider: 'google-gemini',
      model: result.model,
      status: result.ok ? 'success' : result.status,
      input_summary: args.inputSummary,
      output: result.ok ? result.data : null,
      error: result.ok ? null : result.error,
      latency_ms: result.latencyMs,
    })
    .select('id')
    .single();
  if (error) {
    console.warn('[ai-audit] could not record analysis', error.message);
    return null;
  }
  return data.id as string;
}
