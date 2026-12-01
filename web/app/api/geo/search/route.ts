import { NextRequest, NextResponse } from 'next/server';
import { searchPlaces } from '@/lib/geo/nominatim';
import { rateLimit, clientKey } from '@/lib/server/rate-limit';

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim();
  if (q.length < 3) return NextResponse.json({ places: [] });
  const lat = Number(req.nextUrl.searchParams.get('lat'));
  const lng = Number(req.nextUrl.searchParams.get('lng'));
  if (!rateLimit(`geo:${clientKey(req)}`, 30, 60_000)) {
    return NextResponse.json({ error: 'Too many searches. Please wait a moment.' }, { status: 429 });
  }
  try {
    const places = await searchPlaces(q, Number.isFinite(lat) && Number.isFinite(lng) && lat && lng ? { lat, lng } : undefined);
    return NextResponse.json({ places });
  } catch (err) {
    console.warn('[geo/search]', (err as Error).message);
    return NextResponse.json({ error: 'Location search is unavailable right now. Drop a pin on the map instead.' }, { status: 503 });
  }
}
