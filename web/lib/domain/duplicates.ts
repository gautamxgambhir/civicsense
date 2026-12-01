import type { DuplicateCandidate } from '@/lib/types';

/**
 * Combines geo distance, text similarity (pg_trgm) and category agreement into
 * a 0..1 likelihood that a candidate is the same issue. AI rerank (when
 * available) adjusts the score but never deletes or merges anything by itself.
 */
export function scoreDuplicate(c: Pick<DuplicateCandidate, 'distance_m' | 'text_similarity' | 'category_slug'>, categorySlug: string, radiusM = 400): number {
  const distanceScore = Math.max(0, 1 - c.distance_m / radiusM);
  const textScore = Math.min(1, Math.max(0, c.text_similarity) * 1.6);
  const categoryScore = c.category_slug === categorySlug ? 1 : 0;
  const score = 0.4 * distanceScore + 0.35 * textScore + 0.25 * categoryScore;
  return Math.round(score * 1000) / 1000;
}

export function applyAiRerank(base: number, ai: { same_issue: boolean; confidence: number } | null | undefined): number {
  if (!ai) return base;
  const target = ai.same_issue ? Math.max(base, ai.confidence) : Math.min(base, 1 - ai.confidence);
  return Math.round((0.5 * base + 0.5 * target) * 1000) / 1000;
}

/** Candidates worth showing to the citizen before they submit. */
export const DUPLICATE_SHOW_THRESHOLD = 0.55;
/** Candidates worth recording as a "possible duplicate" link for authorities. */
export const DUPLICATE_RECORD_THRESHOLD = 0.6;
