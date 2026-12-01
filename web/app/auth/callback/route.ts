import { NextRequest, NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createUserClient } from '@/lib/supabase/server';

function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return '/';
  return next;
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
  if (providerError) {
    const reason = providerError.replace(/[^\w .,'-]/g, '').slice(0, 120);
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
