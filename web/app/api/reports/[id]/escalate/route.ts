import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, requireUser, ApiError } from '@/lib/server/api';
import { createServiceClient } from '@/lib/supabase/server';
import { APP_URL } from '@/lib/env';

export const runtime = 'nodejs';

const OPEN = ['submitted', 'acknowledged', 'in_review', 'assigned', 'in_progress'];

/**
 * Prepares an escalation to CPGRAMS (national grievance portal) for an overdue
 * report. Like every portal hand-off, it is recorded as awaiting the citizen's
 * own filing — CivicSense does not submit to CPGRAMS itself.
 */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    if (!z.string().uuid().safeParse(params.id).success) throw new ApiError('Not found.', 404, 'not_found');
    const { supabase } = await requireUser();
    const { data: owner } = await supabase.rpc('is_report_owner', { p_report_id: params.id });
    if (!owner) throw new ApiError('Only the reporter can escalate this report.', 403, 'forbidden');

    const service = createServiceClient();
    const { data: report } = await service
      .from('reports')
      .select('id, public_code, title, description, status, sla_due_at, created_at, address, city, state, latitude, longitude, authority_id, authorities(name)')
      .eq('id', params.id)
      .single();
    if (!report) throw new ApiError('Not found.', 404, 'not_found');
    if (!OPEN.includes(report.status)) throw new ApiError('Only open reports can be escalated.', 422);
    if (!report.sla_due_at || new Date(report.sla_due_at) > new Date()) {
      throw new ApiError('This report is not past its expected resolution date yet.', 422);
    }

    const { data: cpgrams } = await service.from('authorities').select('id, website_url').eq('slug', 'cpgrams').single();
    if (!cpgrams) throw new ApiError('Escalation channel is not configured.', 503);
    if (cpgrams.id === report.authority_id) throw new ApiError('This report is already with the national grievance portal.', 422);

    const { data: existing } = await service.from('report_authority_submissions').select('id').eq('report_id', report.id).eq('authority_id', cpgrams.id).limit(1);
    if (existing?.length) throw new ApiError('An escalation already exists for this report.', 409);

    const { data: original } = await service
      .from('report_authority_submissions')
      .select('external_reference, submitted_at, method')
      .eq('report_id', report.id).neq('authority_id', cpgrams.id)
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    const { data: integration } = await service.from('authority_integrations').select('id').eq('authority_id', cpgrams.id).eq('adapter_key', 'web_portal').maybeSingle();

    const authorityName = (report.authorities as unknown as { name: string } | null)?.name ?? 'the responsible civic body';
    const fmt = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    const text = [
      `Subject: Escalation — unresolved civic complaint: ${report.title}`,
      '',
      `A civic issue reported on ${fmt(report.created_at)} to ${authorityName} has not been resolved by the expected date (${fmt(report.sla_due_at)}).`,
      original?.external_reference ? `Original complaint reference: ${original.external_reference}` : 'The original complaint was filed through the authority’s official channel.',
      '',
      `Issue: ${report.description}`,
      `Location: ${[report.address, report.city, report.state].filter(Boolean).join(', ')} (GPS ${Number(report.latitude).toFixed(6)}, ${Number(report.longitude).toFixed(6)})`,
      `Current status: ${report.status.replace('_', ' ')}`,
      `Public record with photos and timeline: ${APP_URL}/issues/${report.id}`,
      `CivicSense reference: ${report.public_code}`,
      '',
      'Request: please direct the concerned department to resolve the issue and share the action taken.',
    ].join('\n');

    const { error } = await service.from('report_authority_submissions').insert({
      report_id: report.id, authority_id: cpgrams.id, integration_id: integration?.id ?? null,
      method: 'web_portal', state: 'awaiting_user_submission', complaint_text: text, official_url: cpgrams.website_url,
    });
    if (error) throw new ApiError('Could not record the escalation.', 500, 'db_error');
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
