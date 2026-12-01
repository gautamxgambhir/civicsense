import { NextRequest, NextResponse } from 'next/server';
import { routeReport } from '@/lib/authority/router';
import { getAdapter } from '@/lib/authority/adapters';
import { reverseGeocode } from '@/lib/geo/nominatim';
import { createServiceClient } from '@/lib/supabase/server';
import { loadCategories, loadRegistry } from '@/lib/server/reference';
import { clientKey, rateLimit } from '@/lib/server/rate-limit';

export const runtime = 'nodejs';

/** Shows the citizen, before submitting, who will be responsible and how the hand-off works. */
export async function GET(req: NextRequest) {
  const lat = Number(req.nextUrl.searchParams.get('lat'));
  const lng = Number(req.nextUrl.searchParams.get('lng'));
  const category = req.nextUrl.searchParams.get('category') ?? '';
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !/^[a-z_]{2,40}$/.test(category)) {
    return NextResponse.json({ error: 'lat, lng and category are required' }, { status: 400 });
  }
  if (!rateLimit(`preview:${clientKey(req)}`, 40, 60_000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
  try {
    const service = createServiceClient();
    const [{ categories }, registry, place] = await Promise.all([
      loadCategories(service),
      loadRegistry(service),
      reverseGeocode(lat, lng).catch(() => null),
    ]);
    const cat = categories.find((c) => c.slug === category);
    if (!cat) return NextResponse.json({ error: 'Unknown category' }, { status: 400 });
    const decision = routeReport(registry, {
      categorySlug: cat.slug, categoryDepartmentType: cat.department_type,
      city: place?.city ?? null, district: place?.district ?? null, state: place?.state ?? null,
      isNationalHighway: place?.isNationalHighway ?? false,
    });
    return NextResponse.json({
      place: place ? { city: place.city, state: place.state, locality: place.locality } : null,
      route: decision
        ? {
            authority: { name: decision.authority.name, shortName: decision.authority.short_name, website: decision.authority.website_url, helpline: decision.authority.helpline, verified: Boolean(decision.authority.contact_verified_at) },
            department: decision.department?.name ?? null,
            matchedBy: decision.matchedBy,
            confidence: decision.confidence,
            explanation: decision.explanation,
            channels: decision.integrations.map((i) => ({ label: i.label, method: i.method, direct: Boolean(getAdapter(i.adapter_key)?.direct) })),
          }
        : null,
    });
  } catch (err) {
    console.warn('[authority/preview]', (err as Error).message);
    return NextResponse.json({ error: 'Routing preview is unavailable right now.' }, { status: 503 });
  }
}
