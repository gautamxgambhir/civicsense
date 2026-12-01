import 'server-only';
import type { z } from 'zod';
import { serverEnv } from '@/lib/env.server';

export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

export type AIResult<T> =
  | { ok: true; data: T; model: string; latencyMs: number }
  | { ok: false; error: string; status: 'failed' | 'unavailable'; model: string | null; latencyMs: number };

const RETRYABLE = new Set([404, 408, 429, 500, 502, 503, 504]);

function extractText(json: unknown): string | null {
  const candidates = (json as { candidates?: { content?: { parts?: { text?: string }[] } }[] })?.candidates;
  const parts = candidates?.[0]?.content?.parts ?? [];
  const text = parts.map((p) => p.text ?? '').join('');
  return text || null;
}

/**
 * Calls Gemini with strict JSON output, trying configured models in order
 * (overloaded/unavailable models fall through to the next). Output is validated
 * with zod; anything that fails validation is treated as a failed analysis —
 * never patched up or guessed.
 */
export async function generateJson<T>(
  schema: z.ZodType<T>,
  parts: GeminiPart[],
  opts: { system: string; temperature?: number; timeoutMs?: number; /** try lighter models first (simple, latency-sensitive tasks) */ preferFast?: boolean }
): Promise<AIResult<T>> {
  const started = Date.now();
  if (!serverEnv.geminiApiKey) {
    return { ok: false, status: 'unavailable', error: 'AI is not configured on this server', model: null, latencyMs: 0 };
  }
  const deadline = started + (opts.timeoutMs ?? serverEnv.aiTimeoutMs);
  let lastError = 'No model available';
  let lastModel: string | null = null;

  const models = opts.preferFast
    ? [...serverEnv.geminiModels.filter((m) => /lite/.test(m)), ...serverEnv.geminiModels.filter((m) => !/lite/.test(m))]
    : serverEnv.geminiModels;
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const left = deadline - Date.now();
    if (left < 1500) break;
    // Share the budget so a hanging (overloaded) model cannot starve the fallbacks.
    const remaining = i === models.length - 1 ? left : Math.max(Math.min(left, 4000), Math.floor(left / (models.length - i)));
    lastModel = model;
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': serverEnv.geminiApiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: opts.system }] },
          contents: [{ role: 'user', parts }],
          generationConfig: { responseMimeType: 'application/json', temperature: opts.temperature ?? 0.1 },
        }),
        signal: AbortSignal.timeout(remaining),
        cache: 'no-store',
      });
      if (!res.ok) {
        lastError = `Model ${model} returned HTTP ${res.status}`;
        if (RETRYABLE.has(res.status)) continue;
        break;
      }
      const text = extractText(await res.json());
      if (!text) {
        lastError = `Model ${model} returned no content`;
        continue;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, ''));
      } catch {
        lastError = `Model ${model} returned invalid JSON`;
        continue;
      }
      const validated = schema.safeParse(parsed);
      if (!validated.success) {
        lastError = `Model ${model} output failed validation: ${validated.error.issues[0]?.message ?? 'unknown'}`;
        continue;
      }
      return { ok: true, data: validated.data, model, latencyMs: Date.now() - started };
    } catch (err) {
      lastError = `Model ${model}: ${(err as Error).name === 'TimeoutError' ? 'timed out' : (err as Error).message}`;
    }
  }
  return { ok: false, status: 'failed', error: lastError, model: lastModel, latencyMs: Date.now() - started };
}
