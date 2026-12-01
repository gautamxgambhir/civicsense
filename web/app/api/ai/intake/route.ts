import { NextRequest, NextResponse } from 'next/server';
import { jsonError, parseBody, requireUser, ApiError } from '@/lib/server/api';
import { IntakeRequestSchema } from '@/lib/validation/report';
import { createServiceClient } from '@/lib/supabase/server';
import { runIntake } from '@/lib/server/report-service';
import { rateLimit } from '@/lib/server/rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser();
    if (!rateLimit(`intake:${user.id}`, 12, 10 * 60_000)) {
      throw new ApiError('AI assistance limit reached for now. You can still submit your report.', 429, 'rate_limited');
    }
    const input = await parseBody(req, IntakeRequestSchema);
    const result = await runIntake(createServiceClient(), user.id, {
      title: input.title,
      description: input.description,
      categorySlug: input.categorySlug ?? null,
      imagePaths: input.imagePaths,
      location: input.location ?? null,
    });
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
