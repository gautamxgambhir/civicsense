/**
 * Data access for the app. The queries and RPCs are the website's
 * (web/lib/data/client.ts); business rules live in the database and the
 * website's API, so both clients behave the same.
 */
import {
  REPORT_COLUMNS,
  type Authority, type AuthorityDepartment, type AuthoritySubmission, type Category, type Comment,
  type DuplicateCandidate, type DuplicateLink, type FeedItem, type FlagReason, type Notification, type Profile,
  type Report, type ReportImage, type ReportStatus, type ReportUpdate, type StatusHistoryEntry, type Subcategory,
  type Severity, type Urgency, type FieldSource,
} from '@/lib/types';
import type { IntakeAnalysis, ResolutionCheck } from '@/lib/ai/schemas';
import { api } from './api';
import { MEDIA_BUCKET } from './config';
import { supabase } from './supabase';

const db = supabase;

function check<T>(res: { data: T | null; error: { message: string; code?: string; hint?: string } | null }): T {
  if (res.error) throw res.error;
  return res.data as T;
}

/* ------------------------------ Reference data ------------------------------ */

export async function fetchCategories(): Promise<{ categories: Category[]; subcategories: Subcategory[] }> {
  const [c, s] = await Promise.all([
    db.from('categories').select('*').eq('is_active', true).order('sort_order'),
    db.from('subcategories').select('*').order('sort_order'),
  ]);
  return { categories: check(c) as Category[], subcategories: check(s) as Subcategory[] };
}

/* ---------------------------------- Media ---------------------------------- */

const signed = new Map<string, { url: string; exp: number }>();

/** Short-lived signed URLs; storage RLS decides whether the viewer may see each file. */
export async function signMedia(paths: string[]): Promise<Record<string, string>> {
  const now = Date.now();
  const out: Record<string, string> = {};
  const need = paths.filter((p) => {
    const hit = signed.get(p);
    if (hit && hit.exp > now) {
      out[p] = hit.url;
      return false;
    }
    return true;
  });
  if (need.length) {
    const { data, error } = await db.storage.from(MEDIA_BUCKET).createSignedUrls(need, 3600);
    if (error) throw error;
    for (const d of data ?? []) {
      if (d.signedUrl && d.path) {
        signed.set(d.path, { url: d.signedUrl, exp: now + 50 * 60 * 1000 });
        out[d.path] = d.signedUrl;
      }
    }
  }
  return out;
}

/** Deletes the caller's own upload that never got attached to a report (storage policy allows only that). */
export async function removeUpload(path: string): Promise<void> {
  await db.storage.from(MEDIA_BUCKET).remove([path]);
}

/* ---------------------------------- Feed ----------------------------------- */

export type FeedTab = 'latest' | 'nearby' | 'supported' | 'following' | 'trending';
export interface FeedParams {
  tab: FeedTab;
  category?: string | null;
  status?: string | null;
  lat?: number | null;
  lng?: number | null;
  radiusKm?: number;
  search?: string | null;
  limit?: number;
  offset?: number;
}

export const FEED_PAGE = 15;

export async function fetchFeed(p: FeedParams): Promise<FeedItem[]> {
  const res = await db.rpc('get_feed', {
    p_tab: p.tab,
    p_category: p.category || null,
    p_status: p.status || null,
    p_lat: p.lat ?? null,
    p_lng: p.lng ?? null,
    p_radius_km: p.radiusKm ?? 5,
    p_search: p.search?.trim() || null,
    p_city: null,
    p_limit: p.limit ?? FEED_PAGE,
    p_offset: p.offset ?? 0,
  });
  return check(res) as FeedItem[];
}

export interface PlatformStats {
  total_reports: number;
  open_reports: number;
  resolved_reports: number;
  resolved_last_30d: number;
  median_days_to_resolve: number | null;
}

export async function fetchPlatformStats(): Promise<PlatformStats | null> {
  const rows = check(await db.rpc('get_platform_stats')) as PlatformStats[];
  return rows[0] ?? null;
}

export interface MapPoint {
  kind: 'point' | 'cluster';
  id: string | null;
  latitude: number;
  longitude: number;
  count: number;
  title: string | null;
  category_slug: string | null;
  status: ReportStatus | null;
  severity: Severity | null;
  support_count: number;
}

export async function fetchMapReports(
  b: { minLat: number; minLng: number; maxLat: number; maxLng: number },
  zoom: number,
  category?: string | null,
  status?: string | null,
): Promise<MapPoint[]> {
  const res = await db.rpc('get_map_reports', {
    p_min_lat: b.minLat, p_min_lng: b.minLng, p_max_lat: b.maxLat, p_max_lng: b.maxLng,
    p_zoom: Math.round(zoom), p_category: category || null, p_status: status || null,
  });
  return check(res) as MapPoint[];
}

/** The feed row for one report (used by the map's preview card). */
export async function fetchReportCard(id: string): Promise<Pick<Report, 'id' | 'public_code' | 'title' | 'status' | 'category_slug' | 'severity' | 'locality' | 'city' | 'address' | 'support_count' | 'comment_count' | 'created_at'> | null> {
  const res = await db
    .from('reports')
    .select('id, public_code, title, status, category_slug, severity, locality, city, address, support_count, comment_count, created_at')
    .eq('id', id)
    .maybeSingle();
  return check(res) as never;
}

/* --------------------------------- Detail ---------------------------------- */

export interface ReportDetail {
  report: Report;
  images: ReportImage[];
  history: StatusHistoryEntry[];
  updates: ReportUpdate[];
  submissions: AuthoritySubmission[];
  duplicates: (DuplicateLink & { candidate: Pick<Report, 'id' | 'public_code' | 'title' | 'status'> | null })[];
  authority: Authority | null;
  department: AuthorityDepartment | null;
  reporter: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_url'> | null;
  actors: Record<string, Pick<Profile, 'id' | 'display_name' | 'username' | 'role'>>;
}

export async function fetchReportDetail(id: string): Promise<ReportDetail | null> {
  const report = check(await db.from('reports').select(REPORT_COLUMNS).eq('id', id).maybeSingle()) as unknown as Report | null;
  if (!report) return null;

  const empty = Promise.resolve({ data: null, error: null });
  const [images, history, updates, submissions, duplicates, authority, department, reporter] = await Promise.all([
    db.from('report_images').select('id, report_id, kind, storage_path, mime_type, size_bytes, width, height, blur_data_url, position, created_at').eq('report_id', id).order('kind').order('position'),
    db.from('report_status_history').select('id, report_id, from_status, to_status, changed_by_public, actor_role, source, note, created_at').eq('report_id', id).order('created_at'),
    db.from('report_updates').select('id, report_id, author_public_id, kind, body, is_public, created_at').eq('report_id', id).order('created_at'),
    db.from('report_authority_submissions').select('*').eq('report_id', id).order('created_at', { ascending: false }),
    db.from('report_duplicates').select('*, candidate:reports!report_duplicates_candidate_id_fkey(id, public_code, title, status)').eq('report_id', id).neq('decision', 'rejected'),
    report.authority_id ? db.from('authorities').select('*').eq('id', report.authority_id).maybeSingle() : empty,
    report.authority_department_id ? db.from('authority_departments').select('*').eq('id', report.authority_department_id).maybeSingle() : empty,
    report.reporter_public_id ? db.from('profiles').select('id, username, display_name, avatar_url').eq('id', report.reporter_public_id).maybeSingle() : empty,
  ]);

  const hist = check(history) as StatusHistoryEntry[];
  const upd = check(updates) as ReportUpdate[];
  const actorIds = Array.from(new Set([...hist.map((h) => h.changed_by_public), ...upd.map((u) => u.author_public_id)].filter((x): x is string => Boolean(x))));
  const actorRows = actorIds.length
    ? (check(await db.from('profiles').select('id, display_name, username, role').in('id', actorIds)) as Pick<Profile, 'id' | 'display_name' | 'username' | 'role'>[])
    : [];

  return {
    report,
    images: check(images) as ReportImage[],
    history: hist,
    updates: upd,
    submissions: check(submissions) as AuthoritySubmission[],
    duplicates: check(duplicates) as ReportDetail['duplicates'],
    authority: check(authority) as Authority | null,
    department: check(department) as AuthorityDepartment | null,
    reporter: check(reporter) as ReportDetail['reporter'],
    actors: Object.fromEntries(actorRows.map((a) => [a.id, a])),
  };
}

export interface MyInteractions {
  supported: boolean;
  following: boolean;
  saved: boolean;
  verification: 'confirmed' | 'disputed' | null;
}

export async function fetchMyInteractions(reportId: string, userId: string): Promise<MyInteractions> {
  const [s, f, sv, v] = await Promise.all([
    db.from('report_supports').select('report_id').eq('report_id', reportId).eq('user_id', userId).maybeSingle(),
    db.from('report_follows').select('report_id').eq('report_id', reportId).eq('user_id', userId).maybeSingle(),
    db.from('saved_reports').select('report_id').eq('report_id', reportId).eq('user_id', userId).maybeSingle(),
    db.from('report_verifications').select('verdict').eq('report_id', reportId).eq('user_id', userId).maybeSingle(),
  ]);
  return {
    supported: Boolean(s.data), following: Boolean(f.data), saved: Boolean(sv.data),
    verification: (v.data?.verdict as 'confirmed' | 'disputed' | undefined) ?? null,
  };
}

export async function isMyReport(reportId: string): Promise<boolean> {
  const res = await db.rpc('is_report_owner', { p_report_id: reportId });
  return Boolean(res.data);
}

/* ------------------------------ Interactions ------------------------------- */

export type Toggle = 'report_supports' | 'report_follows' | 'saved_reports';

export async function setInteraction(table: Toggle, reportId: string, userId: string, on: boolean): Promise<void> {
  const q = on
    ? db.from(table).insert({ report_id: reportId, user_id: userId })
    : db.from(table).delete().eq('report_id', reportId).eq('user_id', userId);
  const { error } = await q;
  if (error && !(on && error.code === '23505')) throw error;
}

export async function flagContent(args: { userId: string; targetType: 'report' | 'comment'; targetId: string; reason: FlagReason; details?: string }): Promise<void> {
  const { error } = await db.from('content_flags').insert({
    reporter_id: args.userId, target_type: args.targetType, target_id: args.targetId,
    reason: args.reason, details: args.details?.trim() || null, duplicate_of: null,
  });
  if (error) throw error;
}

/* -------------------------------- Comments --------------------------------- */

export async function fetchComments(reportId: string): Promise<Comment[]> {
  const res = await db
    .from('comments')
    .select('id, report_id, author_id, parent_id, body, is_official, moderation_state, edited_at, created_at, author:profiles!comments_author_id_fkey(id, username, display_name, avatar_url, role)')
    .eq('report_id', reportId)
    .order('created_at', { ascending: true })
    .limit(500);
  return check(res) as unknown as Comment[];
}

/** Posted through the website's API, which runs comment moderation first. */
export function postComment(reportId: string, body: string, parentId?: string | null) {
  return api<{ comment: Comment; held: boolean }>(`/api/reports/${reportId}/comments`, { body: { body, parentId: parentId ?? null } });
}

export async function deleteComment(id: string): Promise<void> {
  const { error } = await db.from('comments').delete().eq('id', id);
  if (error) throw error;
}

/* --------------------------- Citizen lifecycle RPCs --------------------------- */

export async function verifyResolution(reportId: string, verdict: 'confirmed' | 'disputed', note: string | null): Promise<void> {
  const { error } = await db.rpc('verify_resolution', { p_report_id: reportId, p_verdict: verdict, p_note: note });
  if (error) throw error;
}

export async function respondToInfoRequest(reportId: string, body: string): Promise<void> {
  const { error } = await db.rpc('respond_to_info_request', { p_report_id: reportId, p_body: body });
  if (error) throw error;
}

export async function reporterStatusUpdate(reportId: string, status: ReportStatus, note: string): Promise<void> {
  const { error } = await db.rpc('reporter_status_update', { p_report_id: reportId, p_status: status, p_note: note, p_resolution_paths: null });
  if (error) throw error;
}

export async function recordExternalSubmission(submissionId: string, action: 'opened' | 'reference', reference?: string, referenceUrl?: string): Promise<void> {
  const { error } = await db.rpc('record_external_submission', {
    p_submission_id: submissionId, p_action: action,
    p_reference: action === 'reference' ? reference?.trim() ?? null : null,
    p_reference_url: action === 'reference' && referenceUrl?.trim() ? referenceUrl.trim() : null,
  });
  if (error) throw error;
}

export function requestEscalation(reportId: string) {
  return api<{ ok?: boolean }>(`/api/reports/${reportId}/escalate`, { method: 'POST' });
}

export function compareResolutionPhotos(reportId: string) {
  return api<{ analysis: ResolutionCheck }>(`/api/reports/${reportId}/resolution-check`, { method: 'POST' });
}

export function withdrawReport(reportId: string) {
  return api<{ ok: boolean }>(`/api/reports/${reportId}`, { method: 'DELETE' });
}

/* ------------------------------ Notifications ------------------------------ */

export async function fetchNotifications(limit = 30, before?: string): Promise<Notification[]> {
  let q = db.from('notifications').select('*').order('created_at', { ascending: false }).limit(limit);
  if (before) q = q.lt('created_at', before);
  return check(await q) as Notification[];
}

export async function fetchUnreadCount(): Promise<number> {
  const { count, error } = await db.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
  if (error) throw error;
  return count ?? 0;
}

export async function markNotificationsRead(ids?: string[]): Promise<void> {
  const { error } = await db.rpc('mark_notifications_read', { p_ids: ids ?? null });
  if (error) throw error;
}

/* --------------------------------- Profiles -------------------------------- */

export async function fetchProfile(id: string): Promise<Profile | null> {
  return check(await db.from('profiles').select('*').eq('id', id).maybeSingle()) as Profile | null;
}

export async function updateProfile(id: string, patch: Partial<Pick<Profile, 'display_name' | 'home_city'>>): Promise<void> {
  const { error } = await db.from('profiles').update(patch).eq('id', id);
  if (error) throw error;
}

export type MyReportRow = Pick<Report,
  'id' | 'public_code' | 'title' | 'category_slug' | 'severity' | 'status' | 'status_changed_at' | 'city' | 'locality' | 'address'
  | 'support_count' | 'comment_count' | 'image_count' | 'is_anonymous' | 'moderation_state' | 'moderation_reason' | 'authority_id'
  | 'created_at' | 'updated_at' | 'resolved_at'>;

export async function fetchMyReports(offset = 0, limit = 20, status?: string | null): Promise<MyReportRow[]> {
  const res = await db.rpc('get_my_reports', { p_status: status || null, p_limit: limit, p_offset: offset });
  return check(res) as MyReportRow[];
}

export type ListKind = 'saved_reports' | 'report_supports' | 'report_follows';

export async function fetchListOf(table: ListKind, offset = 0, limit = 20): Promise<(MyReportRow & { saved_at: string })[]> {
  const res = await db
    .from(table)
    .select('created_at, report:reports(id, public_code, title, status, category_slug, severity, city, locality, address, created_at, support_count, comment_count)')
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  const rows = check(res) as unknown as { created_at: string; report: MyReportRow | null }[];
  return rows.filter((r) => r.report).map((r) => ({ ...(r.report as MyReportRow), saved_at: r.created_at }));
}

/* ------------------------------- Reporting -------------------------------- */

export interface Place {
  latitude: number;
  longitude: number;
  displayName: string;
  road: string | null;
  locality: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  countryCode: string | null;
}

export async function reverseGeocode(lat: number, lng: number): Promise<Place | null> {
  const res = await api<{ place: Place | null }>(`/api/geo/reverse?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`, { auth: false, timeoutMs: 20_000 });
  return res.place;
}

export async function searchPlaces(q: string, near?: { lat: number; lng: number } | null): Promise<Place[]> {
  const params = new URLSearchParams({ q });
  if (near) {
    params.set('lat', String(near.lat));
    params.set('lng', String(near.lng));
  }
  const res = await api<{ places: Place[] }>(`/api/geo/search?${params.toString()}`, { auth: false, timeoutMs: 20_000 });
  return res.places ?? [];
}

export interface IntakeResult {
  analysisId: string | null;
  available: boolean;
  error: string | null;
  analysis: IntakeAnalysis | null;
  duplicates: DuplicateCandidate[];
}

export function runIntake(body: {
  title: string; description: string; categorySlug: string | null; imagePaths: string[];
  location: { latitude: number; longitude: number; address?: string; landmark?: string } | null;
}) {
  return api<IntakeResult>('/api/ai/intake', { body, timeoutMs: 70_000 });
}

export function refineDescription(body: { description: string; title: string; categorySlug: string | null; address: string; landmark: string; imagePaths: string[] }) {
  return api<{ text: string; notCivic: boolean }>('/api/ai/refine', { body, timeoutMs: 70_000 });
}

export interface RoutePreview {
  route: null | {
    authority: { name: string; shortName: string; website: string | null; helpline: string | null; verified: boolean };
    department: string | null;
    matchedBy: string;
    explanation: string;
    channels: { label: string; method: string; direct: boolean }[];
  };
}

export function previewRouting(lat: number, lng: number, category: string) {
  return api<RoutePreview>(`/api/authority/preview?lat=${lat}&lng=${lng}&category=${encodeURIComponent(category)}`, { auth: false, timeoutMs: 30_000 });
}

export interface SubmitReportBody {
  title: string;
  description: string;
  categorySlug: string;
  subcategorySlug: string | null;
  severity: Severity;
  urgency: Urgency;
  sources: { category: FieldSource; severity: FieldSource; title: FieldSource };
  isAnonymous: boolean;
  location: { latitude: number; longitude: number; source: 'gps' | 'search' | 'manual' | 'map'; accuracyM?: number; address: string; landmark: string };
  images: { path: string; mimeType: 'image/jpeg'; sizeBytes: number; width: number; height: number; blurDataUrl?: string }[];
  analysisId: string | null;
  acknowledgedDuplicateIds: string[];
  clientRequestId: string;
}

export interface SubmitReportResult {
  id: string;
  publicCode: string;
  moderationState: string;
  authority: { name: string; shortName: string } | null;
  submissionState: string;
  replayed?: boolean;
}

export function submitReport(body: SubmitReportBody) {
  return api<SubmitReportResult>('/api/reports', { body, timeoutMs: 90_000 });
}
