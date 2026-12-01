import 'server-only';
import { serverEnv } from '@/lib/env.server';

export interface ResolvedPlace {
  latitude: number;
  longitude: number;
  displayName: string;
  road: string | null;
  locality: string | null;
  ward: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  countryCode: string | null;
  /** true when the nearest road looks like a National Highway */
  isNationalHighway: boolean;
}

interface NominatimAddress {
  road?: string; neighbourhood?: string; suburb?: string; quarter?: string; city_district?: string;
  city?: string; town?: string; village?: string; municipality?: string; county?: string;
  state_district?: string; state?: string; postcode?: string; country_code?: string;
}
interface NominatimResult {
  lat: string; lon: string; display_name: string; name?: string;
  address?: NominatimAddress; extratags?: Record<string, string>;
}

const UA = 'CivicSense/1.0 (civic issue reporting; server-side geocoding)';
const cache = new Map<string, { value: unknown; expires: number }>();
let lastCall = 0;

async function politeFetch(url: string): Promise<Response> {
  // Nominatim usage policy: max 1 request/second, identify the application.
  const wait = Math.max(0, lastCall + 1100 - Date.now());
  if (wait) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  return fetch(url, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-IN,en' },
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
  });
}

function cached<T>(key: string): T | undefined {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  return undefined;
}
function remember(key: string, value: unknown, ttlMs = 1000 * 60 * 60 * 24) {
  if (cache.size > 2000) cache.clear();
  cache.set(key, { value, expires: Date.now() + ttlMs });
}

const NH_PATTERN = /\b(NH|National Highway)\s*-?\s*\d+/i;

export function normalisePlace(r: NominatimResult): ResolvedPlace {
  const a = r.address ?? {};
  const city = a.city ?? a.town ?? a.municipality ?? a.village ?? null;
  const ref = r.extratags?.ref ?? '';
  return {
    latitude: Number(r.lat),
    longitude: Number(r.lon),
    displayName: r.display_name,
    road: a.road ?? null,
    locality: a.neighbourhood ?? a.suburb ?? a.quarter ?? null,
    ward: a.city_district ?? a.suburb ?? null,
    city,
    district: a.state_district ?? a.county ?? null,
    state: a.state ?? null,
    pincode: a.postcode && /^[1-9][0-9]{5}$/.test(a.postcode.replace(/\s/g, '')) ? a.postcode.replace(/\s/g, '') : null,
    countryCode: a.country_code ?? null,
    isNationalHighway: NH_PATTERN.test(a.road ?? '') || NH_PATTERN.test(ref) || NH_PATTERN.test(r.name ?? ''),
  };
}

export async function reverseGeocode(lat: number, lng: number): Promise<ResolvedPlace | null> {
  const key = `rev:${lat.toFixed(5)},${lng.toFixed(5)}`;
  const hit = cached<ResolvedPlace | null>(key);
  if (hit !== undefined) return hit;
  const url = `${serverEnv.nominatimUrl}/reverse?format=jsonv2&addressdetails=1&extratags=1&zoom=18&lat=${lat}&lon=${lng}`;
  const res = await politeFetch(url);
  if (!res.ok) throw new Error(`Geocoder returned HTTP ${res.status}`);
  const json = (await res.json()) as NominatimResult & { error?: string };
  const place = json.error ? null : normalisePlace(json);
  remember(key, place);
  return place;
}

export async function searchPlaces(query: string, near?: { lat: number; lng: number }): Promise<ResolvedPlace[]> {
  const q = query.trim().slice(0, 200);
  const key = `search:${q.toLowerCase()}:${near ? `${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : ''}`;
  const hit = cached<ResolvedPlace[]>(key);
  if (hit) return hit;
  const params = new URLSearchParams({
    format: 'jsonv2', addressdetails: '1', extratags: '1', limit: '6', countrycodes: 'in', q,
  });
  if (near) {
    const d = 0.5;
    params.set('viewbox', `${near.lng - d},${near.lat + d},${near.lng + d},${near.lat - d}`);
  }
  const res = await politeFetch(`${serverEnv.nominatimUrl}/search?${params}`);
  if (!res.ok) throw new Error(`Geocoder returned HTTP ${res.status}`);
  const json = (await res.json()) as NominatimResult[];
  const places = json.map(normalisePlace);
  remember(key, places);
  return places;
}
