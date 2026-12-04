/**
 * Formatting helpers with no dependencies, shared by the website and the Android app
 * (mobile/ imports this file directly). Keep it free of DOM and Node APIs.
 */

export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const diff = Math.max(0, now - new Date(iso).getTime());
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function formatDistance(km: number | null | undefined): string {
  if (km == null) return '';
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  return name.trim().split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

export function placeLabel(r: { locality?: string | null; city?: string | null; address?: string | null }): string {
  return [r.locality, r.city].filter(Boolean).join(', ') || r.address?.split(',').slice(0, 2).join(',') || 'Location on map';
}

/** Turns a Supabase/PostgREST/fetch error into a short user message. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  const e = err as { message?: string; code?: string; hint?: string };
  if (e.code === '23505') return 'You have already done that.';
  if (e.message?.includes('Failed to fetch') || e.message?.includes('NetworkError')) {
    return 'Network problem. Check your connection and try again.';
  }
  if (e.message?.includes('permission denied')) return 'You are not allowed to do that.';
  if (e.message && e.message.length < 200 && !e.message.includes('PGRST')) return e.message;
  return fallback;
}

/** 'near X' / 'opposite X' are kept as typed; bare landmarks get a 'Near' prefix. */
export function landmarkLabel(landmark: string): string {
  const t = landmark.trim();
  // Landmarks that already say where ("under the flyover", "between X and Y") are kept as written.
  return /^(near|opp\.?|opposite|behind|next to|beside|in front of|under|below|above|between|outside|inside|along|across|at|on|off|facing|after|before|around|corner of)\s/i.test(t)
    ? t.charAt(0).toUpperCase() + t.slice(1)
    : `Near ${t}`;
}
