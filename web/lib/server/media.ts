import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MEDIA_BUCKET } from '@/lib/env';

export interface InlineImage {
  path: string;
  mimeType: string;
  base64: string;
  sizeBytes: number;
}

/** Download stored images for AI analysis. Callers must have checked path ownership/visibility. */
export async function downloadImages(service: SupabaseClient, paths: string[], maxBytes = 6 * 1024 * 1024): Promise<InlineImage[]> {
  const out: InlineImage[] = [];
  for (const path of paths) {
    const { data, error } = await service.storage.from(MEDIA_BUCKET).download(path);
    if (error || !data) continue;
    if (data.size > maxBytes) continue;
    const buf = Buffer.from(await data.arrayBuffer());
    out.push({ path, mimeType: data.type || 'image/jpeg', base64: buf.toString('base64'), sizeBytes: data.size });
  }
  return out;
}

/** Confirms each evidence path exists in storage; returns the ones that do (with size + type from storage). */
export async function verifyEvidenceObjects(service: SupabaseClient, userId: string, paths: string[]) {
  if (paths.length === 0) return new Map<string, { size: number; mimetype: string }>();
  const { data, error } = await service.storage.from(MEDIA_BUCKET).list(`evidence/${userId}`, { limit: 1000 });
  if (error) throw new Error(`Could not verify uploaded images: ${error.message}`);
  const found = new Map<string, { size: number; mimetype: string }>();
  for (const obj of data ?? []) {
    const full = `evidence/${userId}/${obj.name}`;
    if (paths.includes(full)) {
      const meta = (obj.metadata ?? {}) as { size?: number; mimetype?: string };
      found.set(full, { size: meta.size ?? 0, mimetype: meta.mimetype ?? 'image/jpeg' });
    }
  }
  return found;
}

/**
 * Where an attached evidence photo lives: keyed by report, never by uploader.
 * Upload paths contain the uploader's user id (evidence/{uid}/…), which would
 * identify the reporter of an anonymous report to anyone who can see the photo.
 */
export function reportMediaPath(reportId: string, sourcePath: string): string {
  const name = sourcePath.split('/').pop() ?? sourcePath;
  return `reports/${reportId}/${name}`;
}

/** Moves uploads into the report's folder. On any failure, moves back what was moved and throws. */
export async function relocateToReport(service: SupabaseClient, reportId: string, paths: string[]): Promise<Map<string, string>> {
  const moved = new Map<string, string>();
  for (const from of paths) {
    const to = reportMediaPath(reportId, from);
    const { error } = await service.storage.from(MEDIA_BUCKET).move(from, to);
    if (error) {
      await restoreUploads(service, moved);
      throw new Error(`Could not attach photo: ${error.message}`);
    }
    moved.set(from, to);
  }
  return moved;
}

/** Undo relocateToReport so the reporter can retry with the same uploads. Best effort. */
export async function restoreUploads(service: SupabaseClient, moved: Map<string, string>): Promise<void> {
  for (const [from, to] of Array.from(moved)) {
    await service.storage.from(MEDIA_BUCKET).move(to, from);
  }
}

/**
 * Maintenance: photos attached before report-keyed paths existed still sit
 * under evidence/{uid}/. Copy each to reports/{report_id}/, repoint the row,
 * then delete the old object. Safe to run repeatedly.
 */
export async function relocateLegacyEvidence(service: SupabaseClient, limit = 200): Promise<{ moved: number; failed: number }> {
  const { data, error } = await service
    .from('report_images').select('id, report_id, storage_path').like('storage_path', 'evidence/%').limit(limit);
  if (error) throw new Error(error.message);
  let moved = 0;
  let failed = 0;
  for (const row of (data ?? []) as { id: string; report_id: string; storage_path: string }[]) {
    const to = reportMediaPath(row.report_id, row.storage_path);
    const bucket = service.storage.from(MEDIA_BUCKET);
    const { error: copyErr } = await bucket.copy(row.storage_path, to);
    if (copyErr) { failed++; continue; }
    const { error: updErr } = await service.from('report_images').update({ storage_path: to }).eq('id', row.id);
    if (updErr) { await bucket.remove([to]); failed++; continue; }
    await bucket.remove([row.storage_path]);
    moved++;
  }
  return { moved, failed };
}

export async function signedUrls(service: SupabaseClient, paths: string[], expiresIn = 60 * 60 * 24 * 7): Promise<string[]> {
  if (paths.length === 0) return [];
  const { data } = await service.storage.from(MEDIA_BUCKET).createSignedUrls(paths, expiresIn);
  return (data ?? []).map((d) => d.signedUrl).filter((u): u is string => Boolean(u));
}
