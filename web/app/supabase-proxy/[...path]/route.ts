import { NextRequest } from 'next/server';
import { SUPABASE_PROXY_ENABLED, SUPABASE_URL } from '@/lib/env';

/**
 * Same-origin pass-through to Supabase for networks that block *.supabase.co.
 * Only the REST, Auth and Storage APIs are forwarded; credentials are whatever
 * the browser sends (anon key + user JWT), so RLS is unchanged. The service-role
 * key is never added here.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_PREFIXES = ['rest/v1/', 'auth/v1/', 'storage/v1/'];
const FORWARD_REQUEST_HEADERS = [
  'apikey', 'authorization', 'content-type', 'prefer', 'range', 'range-unit', 'accept', 'accept-profile',
  'content-profile', 'x-client-info', 'x-upsert', 'cache-control', 'x-supabase-api-version',
];
const FORWARD_RESPONSE_HEADERS = [
  'content-type', 'content-range', 'cache-control', 'etag', 'last-modified', 'preference-applied', 'location',
  'x-total-count', 'sb-gateway-version',
];

async function handle(req: NextRequest, { params }: { params: { path: string[] } }) {
  if (!SUPABASE_PROXY_ENABLED) {
    return new Response('Not found', { status: 404 });
  }
  const path = params.path.map(encodeURIComponent).join('/');
  if (!ALLOWED_PREFIXES.some((p) => `${path}/`.startsWith(p))) {
    return new Response('Not found', { status: 404 });
  }

  const target = `${SUPABASE_URL}/${path}${req.nextUrl.search}`;
  const headers = new Headers();
  for (const h of FORWARD_REQUEST_HEADERS) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }

  const hasBody = !['GET', 'HEAD'].includes(req.method);
  try {
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body: hasBody ? await req.arrayBuffer() : undefined,
      redirect: 'manual',
      cache: 'no-store',
    });
    const out = new Headers();
    for (const h of FORWARD_RESPONSE_HEADERS) {
      const v = upstream.headers.get(h);
      if (v) out.set(h, v);
    }
    return new Response(upstream.body, { status: upstream.status, headers: out });
  } catch (err) {
    console.error('[supabase-proxy] upstream error', (err as Error).message);
    return Response.json(
      { message: 'CivicSense could not reach its database right now. Please try again shortly.', code: 'upstream_unreachable' },
      { status: 502 }
    );
  }
}

export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE, handle as HEAD };
