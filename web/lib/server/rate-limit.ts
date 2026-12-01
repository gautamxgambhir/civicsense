import 'server-only';
import type { NextRequest } from 'next/server';

/**
 * In-process sliding-window limiter for expensive endpoints (AI, geocoding).
 * Per-instance only; the database enforces the authoritative per-user limits
 * on reports, comments, flags and supports.
 */
const buckets = new Map<string, number[]>();

export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 10_000) buckets.clear();
  return true;
}

export function clientKey(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.ip || 'local';
}
