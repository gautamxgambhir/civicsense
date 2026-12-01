import { NextRequest, NextResponse } from 'next/server';
import { reverseGeocode } from '@/lib/geo/nominatim';
import { rateLimit, clientKey } from '@/lib/server/rate-limit';

export async function GET(req: NextRequest) {
  const lat = Number(req.nextUrl.searchParams.get('lat'));
  const lng = Number(req.nextUrl.searchParams.get('lng'));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: 'Invalid coordinates' }, { status: 400 });
  }
  if (!rateLimit(`geo:${clientKey(req)}`, 30, 60_000)) {
    return NextResponse.json({ error: 'Too many location lookups. Please wait a moment.' }, { status: 429 });
  }
  try {
    const place = await reverseGeocode(lat, lng);
    return NextResponse.json({ place });
  } catch (err) {
    console.warn('[geo/reverse]', (err as Error).message);
    return NextResponse.json({ error: 'Address lookup is unavailable. You can still type the address manually.' }, { status: 503 });
  }
}
