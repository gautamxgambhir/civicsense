import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { MEDIA_BUCKET } from '@/lib/env';
import { relocateLegacyEvidence } from '@/lib/server/media';

export const runtime = 'nodejs';

/**
 * Storage maintenance. Bearer CRON_SECRET.
 * 1. Moves photos attached before report-keyed paths existed (evidence/{uid}/…)
 *    to reports/{report_id}/…, so no photo path identifies its uploader.
 * 2. Deletes photos from abandoned drafts (never attached, older than 24h).
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const service = createServiceClient();

  let relocated = { moved: 0, failed: 0 };
  try {
    relocated = await relocateLegacyEvidence(service);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }

  const { data, error } = await service.rpc('list_orphan_uploads', { p_older_than_hours: 24, p_limit: 500 });
  if (error) return NextResponse.json({ error: error.message, relocated }, { status: 500 });
  const names = ((data ?? []) as { name: string }[]).map((r) => r.name);
  if (names.length === 0) return NextResponse.json({ removed: 0, relocated });
  const { error: rmErr } = await service.storage.from(MEDIA_BUCKET).remove(names);
  if (rmErr) return NextResponse.json({ error: rmErr.message, relocated }, { status: 500 });
  return NextResponse.json({ removed: names.length, relocated });
}
