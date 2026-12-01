import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE_NAME, SUPABASE_ANON_KEY, SUPABASE_PROXY_ENABLED, SUPABASE_PROXY_PATH, SUPABASE_URL } from '@/lib/env';

/** Routes that need a signed-in user. Role checks happen server-side in the pages and in the database. */
const PROTECTED = ['/issues/create', '/my-reports', '/saved', '/notifications', '/settings', '/admin'];
const AUTH_PAGES = ['/login', '/signup'];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return response;

  // Edge runtime cannot use the DNS-over-HTTPS dispatcher; go through our own proxy when enabled.
  const url = SUPABASE_PROXY_ENABLED ? `${request.nextUrl.origin}${SUPABASE_PROXY_PATH}` : SUPABASE_URL;

  const supabase = createServerClient(url, SUPABASE_ANON_KEY, {
    cookieOptions: { name: AUTH_COOKIE_NAME, sameSite: 'lax', path: '/' },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(toSet) {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  let userId: string | null = null;
  try {
    const { data } = await supabase.auth.getUser();
    userId = data.user?.id ?? null;
  } catch {
    // Auth unreachable: treat as signed out for routing; pages show a proper error.
  }

  const { pathname } = request.nextUrl;
  if (!userId && PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    const redirect = request.nextUrl.clone();
    redirect.pathname = '/login';
    redirect.search = `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`;
    return NextResponse.redirect(redirect);
  }
  if (userId && AUTH_PAGES.includes(pathname)) {
    const redirect = request.nextUrl.clone();
    redirect.pathname = '/';
    redirect.search = '';
    return NextResponse.redirect(redirect);
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|supabase-proxy|api/geo|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)'],
};
