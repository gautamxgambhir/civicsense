import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, requireUser, ApiError } from '@/lib/server/api';
import { createServiceClient } from '@/lib/supabase/server';
import { downloadImages } from '@/lib/server/media';
import { checkResolution } from '@/lib/ai/tasks';
import { recordAnalysis } from '@/lib/server/ai-audit';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Advisory AI comparison of before/after photos. Anyone who can view the report
 * may run it once resolution evidence exists; the result is stored and shown as
 * an assistive signal — it never changes the report status.
 */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    if (!z.string().uuid().safeParse(params.id).success) throw new ApiError('Not found.', 404, 'not_found');
    const { supabase, user } = await requireUser();
    const { data: canView } = await supabase.rpc('can_view_report', { p_report_id: params.id });
    if (!canView) throw new ApiError('Not found.', 404, 'not_found');

    const service = createServiceClient();
    const { data: existing } = await service
      .from('report_ai_analyses').select('id, output, status, created_at')
      .eq('report_id', params.id).eq('task', 'resolution_check').eq('status', 'success')
      .order('created_at', { ascending: false }).limit(1).maybeSingle();

    const [{ data: report }, { data: images }, { data: note }] = await Promise.all([
      service.from('reports').select('category_slug, description, status, resolved_at').eq('id', params.id).single(),
      service.from('report_images').select('storage_path, kind, created_at').eq('report_id', params.id).order('position'),
      service.from('report_updates').select('body').eq('report_id', params.id).eq('kind', 'resolution').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (!report || !['resolved', 'verified'].includes(report.status)) throw new ApiError('Report is not resolved yet.', 422);
    const before = (images ?? []).filter((i) => i.kind === 'evidence').map((i) => i.storage_path).slice(0, 2);
    const after = (images ?? []).filter((i) => i.kind === 'resolution').map((i) => i.storage_path).slice(0, 2);
    if (before.length === 0 || after.length === 0) {
      throw new ApiError('Both original evidence and resolution photos are needed for a visual check.', 422);
    }
    if (existing && report.resolved_at && new Date(existing.created_at) > new Date(report.resolved_at)) {
      return NextResponse.json({ analysis: existing.output, cached: true });
    }

    const [b, a] = await Promise.all([downloadImages(service, before), downloadImages(service, after)]);
    const result = await checkResolution({
      category: report.category_slug, description: report.description, resolutionNote: note?.body ?? '',
      before: b.map((i) => ({ mimeType: i.mimeType, base64: i.base64 })),
      after: a.map((i) => ({ mimeType: i.mimeType, base64: i.base64 })),
    });
    await recordAnalysis(service, { task: 'resolution_check', userId: user.id, reportId: params.id, inputSummary: { before, after }, result });
    if (!result.ok) throw new ApiError('The visual check is unavailable right now. Please try later.', 503, 'ai_unavailable');
    return NextResponse.json({ analysis: result.data, cached: false });
  } catch (err) {
    return jsonError(err);
  }
}
