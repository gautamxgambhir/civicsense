import 'server-only';
import { NextResponse } from 'next/server';
import type { ZodType } from 'zod';
import { getSessionContext, type SessionContext } from '@/lib/supabase/server';

export class ApiError extends Error {
  constructor(message: string, public status = 400, public code = 'invalid') {
    super(message);
  }
}

export function jsonError(err: unknown) {
  if (err instanceof ApiError || (err instanceof Error && 'status' in err && typeof (err as { status: unknown }).status === 'number')) {
    const e = err as ApiError;
    return NextResponse.json({ error: e.message, code: e.code ?? 'invalid' }, { status: e.status });
  }
  console.error('[api] unexpected error', err);
  return NextResponse.json({ error: 'Something went wrong on our side. Please try again.', code: 'server_error' }, { status: 500 });
}

export async function requireUser(): Promise<SessionContext & { user: NonNullable<SessionContext['user']> }> {
  let ctx: SessionContext;
  try {
    ctx = await getSessionContext();
  } catch {
    throw new ApiError('Could not verify your session. Please try again.', 503, 'auth_unavailable');
  }
  if (!ctx.user) throw new ApiError('Please sign in to continue.', 401, 'unauthenticated');
  if (ctx.profile?.is_suspended) throw new ApiError('Your account is suspended.', 403, 'suspended');
  return ctx as SessionContext & { user: NonNullable<SessionContext['user']> };
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError('Request body must be JSON.');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ApiError(issue ? `${issue.path.join('.') || 'input'}: ${issue.message}` : 'Invalid input.', 422, 'validation');
  }
  return parsed.data;
}

/** Maps Postgres/PostgREST errors raised by our RPCs and triggers to user-facing messages. */
export function dbErrorToApi(error: { message: string; code?: string; hint?: string | null }): ApiError {
  if (error.hint === 'rate_limited') return new ApiError(error.message, 429, 'rate_limited');
  if (error.code === '42501') return new ApiError(error.message.includes('permission denied') ? 'You are not allowed to do that.' : error.message, 403, 'forbidden');
  if (error.code === '22023' || error.code === 'P0001' || error.code === '23514') return new ApiError(error.message, 422, 'invalid');
  if (error.code === 'P0002') return new ApiError('Not found.', 404, 'not_found');
  return new ApiError('The database rejected this request. Please try again.', 500, 'db_error');
}
