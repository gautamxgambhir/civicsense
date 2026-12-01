import type { ModerationState } from '@/lib/types';

export interface ModerationSignal {
  verdict: 'ok' | 'spam' | 'abusive' | 'irrelevant' | 'suspicious';
  confidence: number;
  reason?: string;
}

/**
 * AI never removes content. High-confidence spam/abuse is held for human
 * review (hidden from the public feed, still visible to its author and
 * moderators). Everything else is published.
 */
export function decideModeration(signal: ModerationSignal | null | undefined): { state: ModerationState; reason: string | null } {
  if (!signal) return { state: 'visible', reason: null };
  const holdAt: Record<ModerationSignal['verdict'], number> = { ok: 2, suspicious: 0.95, irrelevant: 0.9, spam: 0.85, abusive: 0.8 };
  if (signal.confidence >= holdAt[signal.verdict]) {
    return {
      state: 'pending_review',
      reason: `Held for moderator review (automated check: ${signal.verdict}${signal.reason ? ` — ${signal.reason}` : ''})`,
    };
  }
  return { state: 'visible', reason: null };
}

/** Cheap deterministic checks that run even when AI is unavailable. */
export function heuristicSpamSignal(text: string): ModerationSignal | null {
  const links = (text.match(/https?:\/\//gi) ?? []).length;
  const phone = /(\+91[\s-]?)?[6-9]\d{9}/.test(text) && /(call|whatsapp|contact|offer|discount|loan)/i.test(text);
  const repeated = /(.)\1{9,}/.test(text);
  if (links >= 3 || phone || repeated) {
    return { verdict: 'spam', confidence: 0.86, reason: links >= 3 ? 'many links' : phone ? 'promotional contact details' : 'repeated characters' };
  }
  return null;
}
