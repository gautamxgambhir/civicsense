import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { getAdapter } from '@/lib/authority/adapters';
import { canTransition } from '@/lib/domain/status';
import type { AuthorityIntegration, ReportStatus } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Pulls status from direct authority integrations (Open311 etc.) and maps it
 * into the internal lifecycle. Protected by CRON_SECRET. Only integrations that
 * declare supports_status_sync are polled; web-portal channels are never "synced".
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const service = createServiceClient();
  const { data: subs, error } = await service
    .from('report_authority_submissions')
    .select('id, report_id, external_reference, integration_id, authority_integrations!inner(*), reports!inner(status)')
    .in('state', ['submitted_api', 'reference_received', 'status_synced'])
    .not('external_reference', 'is', null)
    .eq('authority_integrations.supports_status_sync', true)
    .limit(100);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let synced = 0;
  for (const s of subs ?? []) {
    const integration = (s as unknown as { authority_integrations: AuthorityIntegration }).authority_integrations;
    const current = (s as unknown as { reports: { status: ReportStatus } }).reports.status;
    const adapter = getAdapter(integration.adapter_key);
    if (!adapter?.fetchStatus || !s.external_reference) continue;
    try {
      const status = await adapter.fetchStatus(
        { integration, complaintText: '', report: { id: s.report_id, publicCode: '', title: '', description: '', categorySlug: '', latitude: 0, longitude: 0, address: '', reportUrl: '', mediaUrls: [] }, getSecret: (n) => process.env[n] },
        s.external_reference
      );
      if (!status) continue;
      await service.from('report_authority_submissions')
        .update({ external_status: status.externalStatus, state: 'status_synced', last_synced_at: new Date().toISOString() })
        .eq('id', s.id);
      if (status.mapped && status.mapped !== current && canTransition(current, status.mapped)) {
        await service.rpc('_apply_status_sync', { p_report_id: s.report_id, p_status: status.mapped, p_note: `Synced from authority system: ${status.externalStatus}` });
      }
      synced++;
    } catch (err) {
      console.warn('[sync] failed for submission', s.id, (err as Error).message);
    }
  }
  return NextResponse.json({ checked: subs?.length ?? 0, synced });
}
