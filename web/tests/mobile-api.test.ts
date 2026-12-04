import { describe, expect, it } from 'vitest';
import { bearerToken } from '@/lib/supabase/bearer';
import { CreateReportSchema, EVIDENCE_PATH } from '@/lib/validation/report';

// What the Android app relies on from the server: bearer-token sessions and safe retries.
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJl';

describe('bearerToken', () => {
  it('reads a well-formed bearer token', () => {
    expect(bearerToken(`Bearer ${JWT}`)).toBe(JWT);
    expect(bearerToken(`bearer   ${JWT}  `)).toBe(JWT);
  });

  it('ignores anything that is not exactly one JWT', () => {
    expect(bearerToken(null)).toBeNull();
    expect(bearerToken('')).toBeNull();
    expect(bearerToken('Basic dXNlcjpwYXNz')).toBeNull();
    expect(bearerToken('Bearer not-a-jwt')).toBeNull();
    expect(bearerToken(`Bearer ${JWT} ${JWT}`)).toBeNull();
    expect(bearerToken(`Bearer ${JWT}.extra`)).toBeNull();
    expect(bearerToken(`Bearer ${'a'.repeat(5000)}.${'b'.repeat(5000)}.c`)).toBeNull();
  });
});

describe('report submission from the app', () => {
  const base = {
    title: 'Deep pothole near the bus stop',
    description: 'A deep pothole has opened up in the left lane near the bus stop.',
    categorySlug: 'pothole',
    severity: 'high' as const,
    location: { latitude: 19.12, longitude: 72.85, source: 'gps' as const },
  };

  it('accepts an idempotency key', () => {
    const id = '4f1d2c3b-5a6e-4f70-8a9b-0c1d2e3f4a5b';
    const parsed = CreateReportSchema.parse({ ...base, clientRequestId: id });
    expect(parsed.clientRequestId).toBe(id);
  });

  it('still accepts submits without one (the website)', () => {
    expect(CreateReportSchema.parse(base).clientRequestId).toBeUndefined();
  });

  it('rejects a malformed idempotency key', () => {
    expect(CreateReportSchema.safeParse({ ...base, clientRequestId: 'retry-1' }).success).toBe(false);
  });

  it('accepts the upload paths the app generates', () => {
    const user = '1ba92a8b-941f-409a-bd31-ec70a14dedbc';
    expect(EVIDENCE_PATH.test(`evidence/${user}/4f1d2c3b-5a6e-4f70-8a9b-0c1d2e3f4a5b.jpg`)).toBe(true);
    expect(EVIDENCE_PATH.test(`evidence/${user}/photo.jpg`)).toBe(false);
  });
});
