'use client';

import { getSupabase } from '@/lib/supabase/browser';
import { MEDIA_BUCKET } from '@/lib/env';
import {
  REPORT_COLUMNS,
  type Authority, type AuthorityDepartment, type AuthoritySubmission, type Category, type Comment,
  type DuplicateLink, type FeedItem, type FlagReason, type Notification, type Profile, type Report,
  type ReportImage, type ReportStatus, type ReportUpdate, type StatusHistoryEntry, type Subcategory,
} from '@/lib/types';

const db = () => getSupabase();

function check<T>(res: { data: T | null; error: { message: string; code?: string; hint?: string } | null }): T {
  if (res.error) throw res.error;
  return res.data as T;
}

/* ------------------------------ Reference data ------------------------------ */

let categoriesPromise: Promise<{ categories: Category[]; subcategories: Subcategory[] }> | null = null;
export function fetchCategories() {
  if (!categoriesPromise) {
    categoriesPromise = Promise.all([
      db().from('categories').select('*').eq('is_active', true).order('sort_order'),
      db().from('subcategories').select('*').order('sort_order'),
    ])
      .then(([c, s]) => ({ categories: check(c) as Category[], subcategories: check(s) as Subcategory[] }))
      .catch((err) => {
        categoriesPromise = null;
        throw err;
      });
  }
  return categoriesPromise;
}

export async function fetchAuthorities(): Promise<(Authority & { departments: AuthorityDepartment[] })[]> {
  const res = await db().from('authorities').select('*, departments:authority_departments(*)').eq('is_active', true).order('name');
  return check(res) as (Authority & { departments: AuthorityDepartment[] })[];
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
    const { data, error } = await db().storage.from(MEDIA_BUCKET).createSignedUrls(need, 3600);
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
  city?: string | null;
  limit?: number;
  offset?: number;
}

export async function fetchFeed(p: FeedParams): Promise<FeedItem[]> {
  const res = await db().rpc('get_feed', {
    p_tab: p.tab,
    p_category: p.category || null,
    p_status: p.status || null,
    p_lat: p.lat ?? null,
    p_lng: p.lng ?? null,
    p_radius_km: p.radiusKm ?? 5,
    p_search: p.search?.trim() || null,
    p_city: p.city || null,
    p_limit: p.limit ?? 20,
    p_offset: p.offset ?? 0,
  });
  return check(res) as FeedItem[];
}

export async function fetchCategoryCounts(days = 30) {
  const res = await db().rpc('get_category_counts', { p_days: days, p_city: null });
  return check(res) as { category_slug: string; total: number; open_count: number; resolved_count: number }[];
}

export async function fetchRecentlyResolved(limit = 4) {
  const res = await db()
    .from('reports')
    .select('id, title, city, locality, category_slug, resolved_at, status')
    .in('status', ['resolved', 'verified'])
    .eq('moderation_state', 'visible')
    .order('resolved_at', { ascending: false })
    .limit(limit);
  const rows = check(res) as Pick<Report, 'id' | 'title' | 'city' | 'locality' | 'category_slug' | 'resolved_at' | 'status'>[];
  // Blurred previews for the side list, the same rule as the feed's cover (first evidence photo).
  // Optional: if this lookup fails the list still renders, just without previews.
  const covers: Record<string, string> = {};
  if (rows.length) {
    const img = await db().from('report_images').select('report_id, blur_data_url, position')
      .in('report_id', rows.map((r) => r.id)).eq('kind', 'evidence').order('position');
    for (const i of (img.data ?? []) as { report_id: string; blur_data_url: string | null }[]) {
      if (i.blur_data_url && !covers[i.report_id]) covers[i.report_id] = i.blur_data_url;
    }
  }
  return rows.map((r) => ({ ...r, cover_blur: covers[r.id] ?? null }));
}

/**
 * Items waiting for a moderator: held reports, held comments and open community flags.
 * Row-level security only returns these to moderators, so for anyone else every count is 0.
 */
export async function fetchModerationCounts() {
  const head = { count: 'exact' as const, head: true };
  const [r, c, f] = await Promise.all([
    db().from('reports').select('id', head).eq('moderation_state', 'pending_review'),
    db().from('comments').select('id', head).eq('moderation_state', 'pending_review'),
    db().from('content_flags').select('id', head).eq('status', 'open'),
  ]);
  const reports = r.count ?? 0, comments = c.count ?? 0, flags = f.count ?? 0;
  return { reports, comments, flags, total: reports + comments + flags };
}

export async function fetchPlatformStats() {
  const res = await db().rpc('get_platform_stats');
  const rows = check(res) as { total_reports: number; open_reports: number; resolved_reports: number; resolved_last_30d: number; median_days_to_resolve: number | null }[];
  return rows[0] ?? null;
}

export async function fetchMapReports(b: { minLat: number; minLng: number; maxLat: number; maxLng: number }, zoom: number, category?: string | null, status?: string | null) {
  const res = await db().rpc('get_map_reports', {
    p_min_lat: b.minLat, p_min_lng: b.minLng, p_max_lat: b.maxLat, p_max_lng: b.maxLng,
    p_zoom: zoom, p_category: category || null, p_status: status || null,
  });
  return check(res) as {
    kind: 'point' | 'cluster'; id: string | null; latitude: number; longitude: number; count: number;
    title: string | null; category_slug: string | null; status: ReportStatus | null; severity: string | null; support_count: number;
  }[];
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
  const reportRes = await db().from('reports').select(REPORT_COLUMNS).eq('id', id).maybeSingle();
  const report = check(reportRes) as unknown as Report | null;
  if (!report) return null;

  const [images, history, updates, submissions, duplicates, authority, department, reporter] = await Promise.all([
    db().from('report_images').select('id, report_id, kind, storage_path, mime_type, size_bytes, width, height, blur_data_url, position, created_at').eq('report_id', id).order('kind').order('position'),
    db().from('report_status_history').select('id, report_id, from_status, to_status, changed_by_public, actor_role, source, note, created_at').eq('report_id', id).order('created_at'),
    db().from('report_updates').select('id, report_id, author_public_id, kind, body, is_public, created_at').eq('report_id', id).order('created_at'),
    db().from('report_authority_submissions').select('*').eq('report_id', id).order('created_at', { ascending: false }),
    db().from('report_duplicates').select('*, candidate:reports!report_duplicates_candidate_id_fkey(id, public_code, title, status)').eq('report_id', id).neq('decision', 'rejected'),
    report.authority_id ? db().from('authorities').select('*').eq('id', report.authority_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    report.authority_department_id ? db().from('authority_departments').select('*').eq('id', report.authority_department_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    report.reporter_public_id ? db().from('profiles').select('id, username, display_name, avatar_url').eq('id', report.reporter_public_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);

  const hist = check(history) as StatusHistoryEntry[];
  const upd = check(updates) as ReportUpdate[];
  const actorIds = Array.from(new Set([...hist.map((h) => h.changed_by_public), ...upd.map((u) => u.author_public_id)].filter((x): x is string => Boolean(x))));
  const actorsRes = actorIds.length
    ? await db().from('profiles').select('id, display_name, username, role').in('id', actorIds)
    : { data: [], error: null };
  const actors = Object.fromEntries((check(actorsRes) as Pick<Profile, 'id' | 'display_name' | 'username' | 'role'>[]).map((a) => [a.id, a]));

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
    actors,
  };
}

export async function fetchMyInteractions(reportId: string, userId: string) {
  const [s, f, sv, v] = await Promise.all([
    db().from('report_supports').select('report_id').eq('report_id', reportId).eq('user_id', userId).maybeSingle(),
    db().from('report_follows').select('report_id').eq('report_id', reportId).eq('user_id', userId).maybeSingle(),
    db().from('saved_reports').select('report_id').eq('report_id', reportId).eq('user_id', userId).maybeSingle(),
    db().from('report_verifications').select('verdict').eq('report_id', reportId).eq('user_id', userId).maybeSingle(),
  ]);
  return {
    supported: Boolean(s.data), following: Boolean(f.data), saved: Boolean(sv.data),
    verification: (v.data?.verdict as 'confirmed' | 'disputed' | undefined) ?? null,
  };
}

export async function isMyReport(reportId: string): Promise<boolean> {
  const res = await db().rpc('is_report_owner', { p_report_id: reportId });
  return Boolean(res.data);
}

/* ------------------------------ Interactions ------------------------------- */

type Toggle = 'report_supports' | 'report_follows' | 'saved_reports';
export async function setInteraction(table: Toggle, reportId: string, userId: string, on: boolean) {
  const q = on
    ? db().from(table).insert({ report_id: reportId, user_id: userId })
    : db().from(table).delete().eq('report_id', reportId).eq('user_id', userId);
  const { error } = await q;
  if (error && !(on && error.code === '23505')) throw error;
}

export async function flagContent(args: { userId: string; targetType: 'report' | 'comment'; targetId: string; reason: FlagReason; details?: string; duplicateOf?: string | null }) {
  const { error } = await db().from('content_flags').insert({
    reporter_id: args.userId, target_type: args.targetType, target_id: args.targetId,
    reason: args.reason, details: args.details?.trim() || null, duplicate_of: args.duplicateOf ?? null,
  });
  if (error) throw error;
}

/* -------------------------------- Comments --------------------------------- */

export async function fetchComments(reportId: string): Promise<Comment[]> {
  const res = await db()
    .from('comments')
    .select('id, report_id, author_id, parent_id, body, is_official, moderation_state, edited_at, created_at, author:profiles!comments_author_id_fkey(id, username, display_name, avatar_url, role)')
    .eq('report_id', reportId)
    .order('created_at', { ascending: true })
    .limit(500);
  return check(res) as unknown as Comment[];
}

export async function postComment(reportId: string, body: string, parentId?: string | null) {
  const res = await fetch(`/api/reports/${reportId}/comments`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body, parentId: parentId ?? null }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? 'Could not post your comment.');
  return json as { comment: Comment; held: boolean };
}

export async function deleteComment(id: string) {
  const { error } = await db().from('comments').delete().eq('id', id);
  if (error) throw error;
}

/* ------------------------------ Notifications ------------------------------ */

export async function fetchNotifications(limit = 50, before?: string): Promise<Notification[]> {
  let q = db().from('notifications').select('*').order('created_at', { ascending: false }).limit(limit);
  if (before) q = q.lt('created_at', before);
  return check(await q) as Notification[];
}

export async function fetchUnreadCount(): Promise<number> {
  const { count, error } = await db().from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
  if (error) throw error;
  return count ?? 0;
}

export async function markNotificationsRead(ids?: string[]) {
  const { error } = await db().rpc('mark_notifications_read', { p_ids: ids ?? null });
  if (error) throw error;
}

/* --------------------------------- Profiles -------------------------------- */

export async function fetchProfileByUsername(username: string): Promise<Profile | null> {
  const res = await db().from('profiles').select('*').eq('username', username.toLowerCase()).maybeSingle();
  return check(res) as Profile | null;
}

export async function fetchPublicReportsBy(profileId: string, limit = 30) {
  const res = await db()
    .from('reports')
    .select('id, public_code, title, status, category_slug, city, locality, created_at, support_count, comment_count')
    .eq('reporter_public_id', profileId)
    .eq('moderation_state', 'visible')
    .order('created_at', { ascending: false })
    .limit(limit);
  return check(res) as Pick<Report, 'id' | 'public_code' | 'title' | 'status' | 'category_slug' | 'city' | 'locality' | 'created_at' | 'support_count' | 'comment_count'>[];
}

export type MyReportRow = Pick<Report, 'id' | 'public_code' | 'title' | 'category_slug' | 'severity' | 'status' | 'status_changed_at' | 'city' | 'locality' | 'address' | 'support_count' | 'comment_count' | 'image_count' | 'is_anonymous' | 'moderation_state' | 'moderation_reason' | 'authority_id' | 'created_at' | 'updated_at' | 'resolved_at'>;

export async function fetchMyReports(offset = 0, limit = 20, status?: string | null): Promise<MyReportRow[]> {
  const res = await db().rpc('get_my_reports', { p_status: status || null, p_limit: limit, p_offset: offset });
  return check(res) as MyReportRow[];
}

export async function fetchListOf(table: 'saved_reports' | 'report_supports' | 'report_follows', offset = 0, limit = 20) {
  const res = await db()
    .from(table)
    .select('created_at, report:reports(id, public_code, title, status, category_slug, city, locality, created_at, support_count, comment_count)')
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  const rows = check(res) as unknown as { created_at: string; report: MyReportRow | null }[];
  return rows.filter((r) => r.report).map((r) => ({ ...(r.report as MyReportRow), saved_at: r.created_at }));
}
