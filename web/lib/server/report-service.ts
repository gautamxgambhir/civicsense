import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { analyzeIntake, moderateText, rerankDuplicates } from '@/lib/ai/tasks';
import type { IntakeAnalysis } from '@/lib/ai/schemas';
import { applyAiRerank, DUPLICATE_RECORD_THRESHOLD, scoreDuplicate } from '@/lib/domain/duplicates';
import { decideModeration, heuristicSpamSignal, type ModerationSignal } from '@/lib/domain/moderation';
import { reverseGeocode, type ResolvedPlace } from '@/lib/geo/nominatim';
import type { CreateReportInput } from '@/lib/validation/report';
import type { DuplicateCandidate } from '@/lib/types';
import { recordAnalysis } from './ai-audit';
import { routeAndSubmit } from './authority-service';
import { downloadImages, relocateToReport, restoreUploads, verifyEvidenceObjects } from './media';
import { loadCategories } from './reference';

export class ReportError extends Error {
  constructor(message: string, public status = 400, public code = 'invalid') {
    super(message);
  }
}

async function safeReverse(lat: number, lng: number): Promise<ResolvedPlace | null> {
  try {
    return await reverseGeocode(lat, lng);
  } catch (err) {
    console.warn('[report-service] reverse geocode failed', (err as Error).message);
    return null;
  }
}

/** Geo + text candidates from SQL, scored, optionally reranked by AI. */
export async function findDuplicates(
  service: SupabaseClient,
  args: { latitude: number; longitude: number; categorySlug: string | null; title: string; description: string; excludeId?: string; userId: string | null; useAi: boolean }
): Promise<DuplicateCandidate[]> {
  const { data, error } = await service.rpc('find_duplicate_candidates', {
    p_lat: args.latitude, p_lng: args.longitude, p_category: args.categorySlug,
    p_text: `${args.title} ${args.description}`.slice(0, 600), p_exclude: args.excludeId ?? null,
  });
  if (error) {
    console.warn('[duplicates] candidate query failed', error.message);
    return [];
  }
  let candidates: DuplicateCandidate[] = (data as DuplicateCandidate[]).map((c) => ({
    ...c, score: scoreDuplicate(c, args.categorySlug ?? ''), ai_same_issue: null, ai_rationale: null,
  }));
  candidates.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  candidates = candidates.slice(0, 5);

  if (args.useAi && candidates.length > 0 && candidates.some((c) => (c.score ?? 0) >= 0.35)) {
    const result = await rerankDuplicates(
      { title: args.title, description: args.description, category: args.categorySlug ?? 'unknown' },
      candidates.map((c) => ({ title: c.title, category: c.category_slug, distance_m: c.distance_m, status: c.status }))
    );
    await recordAnalysis(service, {
      task: 'duplicate_rerank', userId: args.userId, reportId: args.excludeId ?? null,
      inputSummary: { candidates: candidates.map((c) => c.id) }, result,
    });
    if (result.ok) {
      for (const m of result.data.matches) {
        const c = candidates[m.candidate_index];
        if (!c) continue;
        c.ai_same_issue = m.same_issue;
        c.ai_rationale = m.rationale;
        c.score = applyAiRerank(c.score ?? 0, m);
      }
      candidates.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    }
  }
  return candidates;
}

export interface IntakeResponse {
  analysisId: string | null;
  available: boolean;
  error: string | null;
  analysis: IntakeAnalysis | null;
  duplicates: DuplicateCandidate[];
  place: ResolvedPlace | null;
}

/** Pre-submission assistant: classification, structuring, quality hints, image analysis, duplicates. */
export async function runIntake(
  service: SupabaseClient,
  userId: string,
  input: { title: string; description: string; categorySlug: string | null; imagePaths: string[]; location: { latitude: number; longitude: number; address?: string; landmark?: string } | null }
): Promise<IntakeResponse> {
  const owned = input.imagePaths.filter((p) => p.startsWith(`evidence/${userId}/`));
  const [{ categories, subcategories }, place, images] = await Promise.all([
    loadCategories(service),
    input.location ? safeReverse(input.location.latitude, input.location.longitude) : Promise.resolve(null),
    downloadImages(service, owned.slice(0, 3)),
  ]);

  const result = await analyzeIntake({
    title: input.title, description: input.description, userCategory: input.categorySlug,
    categories, subcategories,
    place: {
      address: input.location?.address ?? place?.displayName ?? null, landmark: input.location?.landmark ?? null,
      locality: place?.locality, city: place?.city, state: place?.state,
    },
    images: images.map((i) => ({ mimeType: i.mimeType, base64: i.base64 })),
  });
  const analysisId = await recordAnalysis(service, {
    task: 'intake', userId,
    inputSummary: {
      title_length: input.title.length, description_length: input.description.length, user_category: input.categorySlug,
      image_paths: images.map((i) => i.path), city: place?.city ?? null, state: place?.state ?? null,
    },
    result,
  });

  const duplicates = input.location
    ? await findDuplicates(service, {
        latitude: input.location.latitude, longitude: input.location.longitude,
        categorySlug: (result.ok ? result.data.category_slug : null) ?? input.categorySlug,
        title: input.title || (result.ok ? result.data.suggested_title : ''), description: input.description,
        userId, useAi: result.ok,
      })
    : [];

  return {
    analysisId,
    available: result.ok,
    error: result.ok ? null : 'AI assistance is unavailable right now. You can still submit and fill in the details yourself.',
    analysis: result.ok ? result.data : null,
    duplicates,
    place,
  };
}

export interface CreatedReport {
  id: string;
  publicCode: string;
  moderationState: string;
  authority: { name: string; shortName: string } | null;
  submissionState: string;
  /** true when this was a retry of a submit that had already created the report */
  replayed?: boolean;
}

/**
 * The report an earlier submit with the same idempotency key created, if any.
 * Lets a client whose connection dropped after submitting retry safely.
 */
async function findReplayedReport(service: SupabaseClient, userId: string, clientRequestId: string): Promise<CreatedReport | null> {
  const { data: report, error } = await service
    .from('reports')
    .select('id, public_code, moderation_state, authority_id')
    .eq('reporter_id', userId)
    .eq('client_request_id', clientRequestId)
    .maybeSingle();
  if (error || !report) return null;
  const [{ data: authority }, { data: submission }] = await Promise.all([
    report.authority_id
      ? service.from('authorities').select('name, short_name').eq('id', report.authority_id).maybeSingle()
      : Promise.resolve({ data: null }),
    service.from('report_authority_submissions').select('state').eq('report_id', report.id).order('created_at').limit(1).maybeSingle(),
  ]);
  return {
    id: report.id as string,
    publicCode: report.public_code as string,
    moderationState: report.moderation_state as string,
    authority: authority ? { name: authority.name as string, shortName: authority.short_name as string } : null,
    submissionState: (submission?.state as string | undefined) ?? (report.authority_id ? 'awaiting_user_submission' : 'not_routable'),
    replayed: true,
  };
}

export async function createReport(service: SupabaseClient, userId: string, input: CreateReportInput): Promise<CreatedReport> {
  // A retried submit returns the report it already created (checked before rate limits and photo checks,
  // because the first attempt has already moved the photos into the report's folder).
  if (input.clientRequestId) {
    const previous = await findReplayedReport(service, userId, input.clientRequestId);
    if (previous) return previous;
  }

  const { data: allowed, error: rlErr } = await service.rpc('report_rate_limit_ok', { p_user_id: userId });
  if (rlErr) throw new ReportError('Could not check submission limits. Please try again.', 503, 'db_unavailable');
  if (!allowed) throw new ReportError('You have submitted many reports recently. Please wait before submitting more.', 429, 'rate_limited');

  const { data: profile } = await service.from('profiles').select('is_suspended').eq('id', userId).single();
  if (profile?.is_suspended) throw new ReportError('Your account is suspended from reporting.', 403, 'suspended');

  const { categories, subcategories } = await loadCategories(service);
  const category = categories.find((c) => c.slug === input.categorySlug);
  if (!category) throw new ReportError('Choose a valid category.');
  if (input.subcategorySlug && !subcategories.some((s) => s.slug === input.subcategorySlug && s.category_slug === category.slug)) {
    throw new ReportError('Subcategory does not belong to the chosen category.');
  }

  // Images must be the user's own uploads and must exist in storage
  for (const img of input.images) {
    if (!img.path.startsWith(`evidence/${userId}/`)) throw new ReportError('Invalid image reference.', 403, 'forbidden');
  }
  const stored = await verifyEvidenceObjects(service, userId, input.images.map((i) => i.path));
  const missing = input.images.filter((i) => !stored.has(i.path));
  if (missing.length) throw new ReportError('Some photos did not finish uploading. Remove and re-add them.', 400, 'missing_upload');

  // Server-side location resolution is authoritative for routing
  const place = await safeReverse(input.location.latitude, input.location.longitude);
  if (place?.countryCode && place.countryCode !== 'in') throw new ReportError('CivicSense currently supports locations in India only.');

  // Moderation: reuse the intake analysis when present, otherwise a quick check
  let moderation: ModerationSignal | null = heuristicSpamSignal(`${input.title}\n${input.description}`);
  let intake: IntakeAnalysis | null = null;
  if (input.analysisId) {
    const { data } = await service
      .from('report_ai_analyses')
      .select('output, status, user_id, report_id')
      .eq('id', input.analysisId)
      .maybeSingle();
    if (data && data.user_id === userId && !data.report_id && data.status === 'success') {
      intake = data.output as IntakeAnalysis;
      if (!moderation) moderation = intake.moderation;
    }
  }
  if (!moderation && !intake) {
    const result = await moderateText(`${input.title}\n\n${input.description}`, 'report');
    await recordAnalysis(service, { task: 'moderation', userId, inputSummary: { length: input.description.length }, result });
    if (result.ok) moderation = result.data;
  }
  const mod = decideModeration(moderation);

  const { data: report, error } = await service
    .from('reports')
    .insert({
      reporter_id: userId,
      is_anonymous: input.isAnonymous,
      title: input.title,
      description: input.description,
      category_slug: category.slug,
      subcategory_slug: input.subcategorySlug ?? null,
      severity: input.severity,
      urgency: input.urgency,
      category_source: input.sources.category,
      severity_source: input.sources.severity,
      title_source: input.sources.title,
      latitude: input.location.latitude,
      longitude: input.location.longitude,
      location_source: input.location.source,
      location_accuracy_m: input.location.accuracyM ?? null,
      address: input.location.address || place?.displayName?.slice(0, 400) || '',
      landmark: input.location.landmark,
      locality: place?.locality ?? null,
      ward: place?.ward ?? null,
      city: place?.city ?? null,
      district: place?.district ?? null,
      state: place?.state ?? null,
      pincode: place?.pincode ?? null,
      ai_summary: intake?.structured.what_happened ?? null,
      ai_structured: intake
        ? { ...intake.structured, image_observations: intake.image_findings.flatMap((f) => f.observations) }
        : null,
      moderation_state: mod.state,
      moderation_reason: mod.reason,
      ...(input.clientRequestId ? { client_request_id: input.clientRequestId } : {}),
    })
    .select('id, public_code, title, description, category_slug, severity, latitude, longitude, address, landmark, locality, city, district, state, pincode, created_at')
    .single();
  if (error || !report) {
    // Two copies of the same submit raced: the other one created the report.
    if (error?.code === '23505' && input.clientRequestId) {
      const previous = await findReplayedReport(service, userId, input.clientRequestId);
      if (previous) return previous;
    }
    console.error('[report-service] insert failed', error?.message);
    throw new ReportError('Could not save your report. Please try again.', 500, 'db_error');
  }

  const cleanup: PromiseLike<unknown>[] = [];
  if (input.images.length) {
    // Move photos out of the uploader's folder so their path never identifies the reporter.
    let moved: Map<string, string>;
    try {
      moved = await relocateToReport(service, report.id, input.images.map((i) => i.path));
    } catch (err) {
      console.error('[report-service] photo relocation failed', (err as Error).message);
      await service.from('reports').delete().eq('id', report.id);
      throw new ReportError('Could not attach your photos. Please try again.', 500, 'storage_error');
    }
    const { error: imgErr } = await service.from('report_images').insert(
      input.images.map((img, position) => ({
        report_id: report.id, uploader_id: userId, kind: 'evidence', storage_path: moved.get(img.path) ?? img.path,
        mime_type: stored.get(img.path)?.mimetype || img.mimeType,
        size_bytes: stored.get(img.path)?.size || img.sizeBytes,
        width: img.width ?? null, height: img.height ?? null, blur_data_url: img.blurDataUrl ?? null, position,
      }))
    );
    if (imgErr) {
      await restoreUploads(service, moved);
      await service.from('reports').delete().eq('id', report.id);
      throw new ReportError('Could not attach your photos. Please try again.', 500, 'db_error');
    }
  }

  if (input.analysisId && intake) {
    cleanup.push(service.from('report_ai_analyses').update({ report_id: report.id }).eq('id', input.analysisId).eq('user_id', userId));
  }

  await service.from('report_status_history').insert({
    report_id: report.id, from_status: null, to_status: 'submitted', changed_by: userId, actor_role: 'citizen',
    note: mod.state === 'pending_review' ? 'Held for moderator review before appearing publicly' : null,
  });

  // Duplicate links for authorities (never auto-merged)
  const dupes = await findDuplicates(service, {
    latitude: report.latitude, longitude: report.longitude, categorySlug: report.category_slug,
    title: report.title, description: report.description, excludeId: report.id, userId, useAi: false,
  });
  const links = dupes.filter((d) => (d.score ?? 0) >= DUPLICATE_RECORD_THRESHOLD);
  if (links.length) {
    cleanup.push(
      service.from('report_duplicates').insert(
        links.map((d) => ({
          report_id: report.id, candidate_id: d.id, similarity: Math.min(1, d.score ?? 0), distance_m: d.distance_m,
          method: 'geo_text', rationale: input.acknowledgedDuplicateIds.includes(d.id) ? 'Reporter saw this match and chose to submit separately' : null,
        }))
      )
    );
  }

  let routing: Awaited<ReturnType<typeof routeAndSubmit>> = { decision: null, outcome: null };
  try {
    routing = await routeAndSubmit(service, report, category, {
      isNationalHighway: place?.isNationalHighway ?? false,
      evidencePaths: input.images.map((i) => i.path),
    });
  } catch (err) {
    console.error('[report-service] routing failed', (err as Error).message);
  }
  await Promise.allSettled(cleanup);

  return {
    id: report.id as string,
    publicCode: report.public_code as string,
    moderationState: mod.state,
    authority: routing.decision ? { name: routing.decision.authority.name, shortName: routing.decision.authority.short_name } : null,
    submissionState: routing.outcome?.state ?? (routing.decision ? 'awaiting_user_submission' : 'not_routable'),
  };
}
