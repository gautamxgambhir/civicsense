/**
 * Public configuration, compiled in from EXPO_PUBLIC_* values (see .env.example).
 * Nothing secret lives here: the Supabase anon key is public by design, and AI
 * keys stay on the website's server.
 */
const clean = (value: string | undefined) => (value ?? '').trim().replace(/\/+$/, '');

/** The CivicSense website: the app calls its /api routes. */
export const SITE_URL = clean(process.env.EXPO_PUBLIC_SITE_URL) || 'https://civicsense-india.vercel.app';

/**
 * Supabase is reached through the website's same-origin proxy by default, so the
 * app keeps working on networks that block *.supabase.co (seen in India).
 */
export const SUPABASE_URL = clean(process.env.EXPO_PUBLIC_SUPABASE_URL) || `${SITE_URL}/supabase-proxy`;
export const SUPABASE_ANON_KEY = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();

export const GOOGLE_AUTH_ENABLED = process.env.EXPO_PUBLIC_GOOGLE_AUTH_ENABLED === 'true';

/** Raster map tiles. OpenStreetMap's standard tiles by default, as on the website. */
export const MAP_TILE_URL = clean(process.env.EXPO_PUBLIC_MAP_TILE_URL) || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const MAP_ATTRIBUTION = '© OpenStreetMap contributors';

export const MEDIA_BUCKET = 'report-media';
export const APP_SCHEME = 'civicsense';
/** Where Google sign-in hands the PKCE code back to the app (see web/app/auth/callback). */
export const AUTH_CALLBACK_URL = `${APP_SCHEME}://auth/callback`;

export const isConfigured = () => SUPABASE_ANON_KEY.length > 0;

export const INDIA_CENTER = { latitude: 22.5, longitude: 79 };
export const INDIA_BOUNDS = { minLat: 6, maxLat: 38, minLng: 68, maxLng: 98 };

export function inIndia(lat: number, lng: number): boolean {
  return lat >= INDIA_BOUNDS.minLat && lat <= INDIA_BOUNDS.maxLat && lng >= INDIA_BOUNDS.minLng && lng <= INDIA_BOUNDS.maxLng;
}
