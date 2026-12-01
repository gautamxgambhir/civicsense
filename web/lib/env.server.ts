import 'server-only';

/** Server-only secrets. Never import this module from client components. */
export const serverEnv = {
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
  /** Comma separated, tried in order. Larger models first, lighter fallbacks after. */
  geminiModels: (process.env.GEMINI_MODELS ?? 'gemini-3.8-flash,gemini-3.5-flash,gemini-3.5-flash-lite')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean),
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 25000),
  nominatimUrl: (process.env.NOMINATIM_URL ?? 'https://nominatim.openstreetmap.org').replace(/\/$/, ''),
  /** Resolve *.supabase.co through DNS-over-HTTPS (for networks whose DNS blocks Supabase). */
  supabaseDoh: process.env.SUPABASE_DNS_OVER_HTTPS === 'true',
};

export function hasServiceRole(): boolean {
  return serverEnv.serviceRoleKey.length > 0;
}

export function hasAI(): boolean {
  return serverEnv.geminiApiKey.length > 0;
}
