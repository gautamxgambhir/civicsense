import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { dbErrorToApi, jsonError, parseBody, requireUser, ApiError } from '@/lib/server/api';
import { UpdateReportSchema } from '@/lib/validation/report';

/** Reporter edits text fields. Runs as the user: RLS + column grants + trigger enforce who/when. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    if (!z.string().uuid().safeParse(params.id).success) throw new ApiError('Not found.', 404, 'not_found');
    const { supabase } = await requireUser();
    const patch = await parseBody(req, UpdateReportSchema);
    if (Object.keys(patch).length === 0) throw new ApiError('Nothing to update.');
    const { data, error } = await supabase.from('reports').update(patch).eq('id', params.id).select('id');
    if (error) throw dbErrorToApi(error);
    if (!data?.length) throw new ApiError('You can only edit your own reports.', 403, 'forbidden');
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    if (!z.string().uuid().safeParse(params.id).success) throw new ApiError('Not found.', 404, 'not_found');
    const { supabase } = await requireUser();
    const { data, error } = await supabase.from('reports').delete().eq('id', params.id).select('id');
    if (error) throw dbErrorToApi(error);
    if (!data?.length) throw new ApiError('You can only withdraw your own reports.', 403, 'forbidden');
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
