import { NextRequest, NextResponse } from 'next/server';
import { jsonError, parseBody, requireUser } from '@/lib/server/api';
import { CreateReportSchema } from '@/lib/validation/report';
import { createServiceClient } from '@/lib/supabase/server';
import { createReport } from '@/lib/server/report-service';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Creates a report. The caller is authenticated from the session cookie; the
 * insert uses the service role (clients have no INSERT privilege on reports)
 * after validation, ownership checks, rate limits and moderation.
 */
export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser();
    const input = await parseBody(req, CreateReportSchema);
    const created = await createReport(createServiceClient(), user.id, input);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
