import { NextRequest, NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createUserClient } from '@/lib/supabase/server';

function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return '/';
  return next;
}

/** The Android app's own link scheme (mobile/app.json "scheme"). */
const ANDROID_CALLBACK = 'civicsense://auth/callback';

/**
 * Google sign-in started in the Android app lands here with `app=android`.
 * The PKCE code verifier lives in the app, so the code is not exchanged here:
 * it is handed back to the app, which exchanges it itself. Only the fixed app
 * scheme is ever targeted, and a code is useless without the app's verifier.
 * A page (not a bare redirect) so there is a visible way back if the browser
 * does not follow the app link on its own.
 */
function handBackToApp(params: Record<string, string>): Response {
  const target = `${ANDROID_CALLBACK}?${new URLSearchParams(params).toString()}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Back to CivicSense</title><meta http-equiv="refresh" content="0;url=${target}">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:#F3F7FA;color:#111827}
main{text-align:center;padding:24px}a{display:inline-block;margin-top:12px;padding:12px 22px;border-radius:999px;background:#0F6B65;color:#fff;text-decoration:none;font-weight:600}</style></head>
<body><main><p>${params.error ? 'Sign-in did not finish.' : 'Signed in. Returning to the app…'}</p><a href="${target}">Open CivicSense</a></main>
<script>location.replace(${JSON.stringify(target)});</script></body></html>`;
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

/**
 * Handles OAuth / PKCE code exchange (?code=) and email links that use
 * token_hash (?token_hash=&type=) — e.g. signup confirmation and password recovery.
 * Using token_hash links pointing at this site keeps email links working where
 * *.supabase.co is blocked.
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const next = safeNext(url.searchParams.get('next'));
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const providerError = url.searchParams.get('error_description') ?? url.searchParams.get('error');
  const reason = providerError ? providerError.replace(/[^\w .,'-]/g, '').slice(0, 120) : '';

  if (url.searchParams.get('app') === 'android') {
    if (providerError) return handBackToApp({ error: reason || 'oauth' });
    if (code && /^[A-Za-z0-9._-]{8,512}$/.test(code)) return handBackToApp({ code });
    return handBackToApp({ error: 'link' });
  }

  if (providerError) {
    return NextResponse.redirect(new URL(`/login?error=oauth&reason=${encodeURIComponent(reason)}`, url.origin));
  }
  const supabase = createUserClient();

  try {
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(new URL(next, url.origin));
    } else if (tokenHash && type) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
      if (!error) return NextResponse.redirect(new URL(type === 'recovery' ? '/reset-password' : next, url.origin));
    }
  } catch (err) {
    console.warn('[auth/callback]', (err as Error).message);
  }
  return NextResponse.redirect(new URL('/login?error=link', url.origin));
}
