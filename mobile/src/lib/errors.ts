import { errorMessage } from '@/lib/format-core';

/** Errors from the website's API carry the status and code it returned. */
export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export const OFFLINE_MESSAGE = 'No connection. Check your internet and try again.';

export function isNetworkError(err: unknown): boolean {
  if (err instanceof ApiError) return err.status === 0;
  const message = (err as { message?: string } | null)?.message ?? '';
  return /Network request failed|Failed to fetch|NetworkError|network error|timed out|timeout/i.test(message);
}

/** A short message a person can act on, for any error the app can meet. */
export function friendlyError(err: unknown, fallback?: string): string {
  if (isNetworkError(err)) return err instanceof ApiError ? err.message : OFFLINE_MESSAGE;
  return errorMessage(err, fallback);
}
