import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { routeReport, type RouteDecision } from '@/lib/authority/router';
import { buildComplaintText } from '@/lib/authority/complaint';
import { getAdapter, type SubmissionOutcome } from '@/lib/authority/adapters';
import { loadRegistry } from './reference';
import { signedUrls } from './media';
import { APP_URL } from '@/lib/env';
import type { Category, Severity } from '@/lib/types';

export interface RoutableReport {
  id: string;
  public_code: string;
  title: string;
  description: string;
  category_slug: string;
  severity: Severity;
  latitude: number;
  longitude: number;
  address: string;
  landmark: string;
  locality: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  created_at: string;
}

/**
 * AuthorityRouter → AuthorityRegistry → AuthorityAdapter.
 * Routes a stored report, records the routing decision on the report and
 * creates the submission record with an honest state.
 */
export async function routeAndSubmit(
  service: SupabaseClient,
  report: RoutableReport,
  category: Category,
  opts: { isNationalHighway: boolean; evidencePaths: string[] }
): Promise<{ decision: RouteDecision | null; outcome: SubmissionOutcome | null }> {
  const registry = await loadRegistry(service);
  const decision = routeReport(registry, {
    categorySlug: report.category_slug,
    categoryDepartmentType: category.department_type,
    city: report.city,
    district: report.district,
    state: report.state,
    isNationalHighway: opts.isNationalHighway,
  });

  const reportUrl = `${APP_URL}/issues/${report.id}`;
  const complaintText = buildComplaintText(
    {
      publicCode: report.public_code, title: report.title, description: report.description,
      categoryName: category.name, severity: report.severity, address: report.address, landmark: report.landmark,
      locality: report.locality, city: report.city, state: report.state, pincode: report.pincode,
      latitude: report.latitude, longitude: report.longitude, reportUrl,
      photoCount: opts.evidencePaths.length, createdAt: report.created_at,
    },
    decision?.authority ?? null,
    decision?.department ?? null
  );

  if (!decision) {
    await service.from('report_authority_submissions').insert({
      report_id: report.id, state: 'not_routable', complaint_text: complaintText,
    });
    return { decision: null, outcome: null };
  }

  await service
    .from('reports')
    .update({
      authority_id: decision.authority.id,
      authority_department_id: decision.department?.id ?? null,
      routing_confidence: decision.confidence,
      routing_explanation: decision.explanation,
      sla_due_at: new Date(new Date(report.created_at).getTime() + category.sla_days * 86400000).toISOString(),
    })
    .eq('id', report.id);

  // Try integrations in priority order: the first direct integration that succeeds wins;
  // otherwise the best user-action channel is recorded.
  let outcome: SubmissionOutcome | null = null;
  let chosen = decision.integrations[0] ?? null;
  const direct = decision.integrations.filter((i) => getAdapter(i.adapter_key)?.direct);
  for (const integration of direct) {
    const adapter = getAdapter(integration.adapter_key)!;
    const mediaUrls = await signedUrls(service, opts.evidencePaths.slice(0, 1));
    const attempt = await adapter.submit({
      integration, complaintText,
      report: {
        id: report.id, publicCode: report.public_code, title: report.title, description: report.description,
        categorySlug: report.category_slug, latitude: report.latitude, longitude: report.longitude,
        address: report.address, reportUrl, mediaUrls,
      },
      getSecret: (name) => process.env[name],
    });
    await service.from('report_authority_submissions').insert({
      report_id: report.id, authority_id: decision.authority.id, integration_id: integration.id,
      method: attempt.method, state: attempt.state, complaint_text: complaintText, official_url: attempt.officialUrl,
      external_reference: attempt.externalReference ?? null, external_status: attempt.externalStatus ?? null,
      response: attempt.response ?? null, error: attempt.error ?? null,
      attempted_at: new Date().toISOString(), submitted_at: attempt.submittedAt ?? null,
    });
    if (attempt.state !== 'failed') return { decision, outcome: attempt };
    outcome = attempt;
  }

  const fallback = decision.integrations.find((i) => !getAdapter(i.adapter_key)?.direct) ?? null;
  chosen = fallback ?? chosen;
  if (chosen) {
    const adapter = getAdapter(chosen.adapter_key);
    const userOutcome = adapter
      ? await adapter.submit({
          integration: chosen, complaintText,
          report: {
            id: report.id, publicCode: report.public_code, title: report.title, description: report.description,
            categorySlug: report.category_slug, latitude: report.latitude, longitude: report.longitude,
            address: report.address, reportUrl, mediaUrls: [],
          },
          getSecret: () => undefined,
        })
      : { state: 'awaiting_user_submission' as const, method: chosen.method, officialUrl: chosen.official_url };
    await service.from('report_authority_submissions').insert({
      report_id: report.id, authority_id: decision.authority.id, integration_id: chosen.id,
      method: userOutcome.method, state: userOutcome.state, complaint_text: complaintText,
      official_url: userOutcome.officialUrl,
    });
    outcome = userOutcome;
  } else if (!outcome) {
    // Authority known but no channel registered at all
    await service.from('report_authority_submissions').insert({
      report_id: report.id, authority_id: decision.authority.id, state: 'awaiting_user_submission',
      complaint_text: complaintText, official_url: decision.authority.website_url,
    });
  }
  return { decision, outcome };
}
