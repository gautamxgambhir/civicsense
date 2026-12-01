import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { STATUS_TRANSITIONS, canTransition, statusGroup } from '@/lib/domain/status';
import { applyAiRerank, scoreDuplicate } from '@/lib/domain/duplicates';
import { decideModeration, heuristicSpamSignal } from '@/lib/domain/moderation';
import { SUBMISSION_META, DIRECT_METHODS } from '@/lib/domain/submission';
import { buildComplaintText } from '@/lib/authority/complaint';
import { CreateReportSchema, EVIDENCE_PATH } from '@/lib/validation/report';
import { normalisePlace } from '@/lib/geo/nominatim';
import type { ReportStatus } from '@/lib/types';

describe('status lifecycle', () => {
  it('matches the SQL is_valid_status_transition function exactly', () => {
    const sql = fs.readFileSync(path.resolve(__dirname, '../../supabase/migrations/20261129000002_logic_and_policies.sql'), 'utf8');
    const fn = sql.slice(sql.indexOf('create or replace function public.is_valid_status_transition'), sql.indexOf('-- Internal: apply a status change'));
    const parsed: Record<string, string[]> = {};
    for (const m of fn.matchAll(/when '(\w+)'\s+then p_to in \(([^)]*)\)/g)) {
      parsed[m[1]] = [...m[2].matchAll(/'(\w+)'/g)].map((x) => x[1]).sort();
    }
    const ts = Object.fromEntries(Object.entries(STATUS_TRANSITIONS).map(([k, v]) => [k, [...v].sort()]));
    expect(parsed).toEqual(ts);
  });

  it('never allows jumping straight to verified', () => {
    for (const from of Object.keys(STATUS_TRANSITIONS) as ReportStatus[]) {
      if (from !== 'resolved') expect(canTransition(from, 'verified')).toBe(false);
    }
  });

  it('groups statuses for filters', () => {
    expect(statusGroup('needs_info')).toBe('open');
    expect(statusGroup('verified')).toBe('resolved');
    expect(statusGroup('duplicate')).toBe('closed');
  });
});

describe('submission honesty', () => {
  it('only marks authority-confirmed states as confirmed', () => {
    const confirmed = Object.entries(SUBMISSION_META).filter(([, m]) => m.confirmed).map(([k]) => k).sort();
    expect(confirmed).toEqual(['confirmed', 'reference_received', 'status_synced', 'submitted_api']);
  });
  it('treats only API methods as direct', () => {
    expect(DIRECT_METHODS).toEqual(['api', 'open311']);
  });
});

describe('duplicate scoring', () => {
  it('scores a close, similar, same-category report highly', () => {
    expect(scoreDuplicate({ distance_m: 20, text_similarity: 0.6, category_slug: 'pothole' }, 'pothole')).toBeGreaterThan(0.85);
  });
  it('scores a far, unrelated report low', () => {
    expect(scoreDuplicate({ distance_m: 390, text_similarity: 0.05, category_slug: 'waste' }, 'pothole')).toBeLessThan(0.15);
  });
  it('AI rerank moves the score but stays within 0..1', () => {
    const base = 0.5;
    expect(applyAiRerank(base, { same_issue: true, confidence: 0.9 })).toBeGreaterThan(base);
    expect(applyAiRerank(base, { same_issue: false, confidence: 0.9 })).toBeLessThan(base);
    expect(applyAiRerank(base, null)).toBe(base);
  });
});

describe('moderation decisions', () => {
  it('holds high-confidence abuse for review instead of deleting it', () => {
    expect(decideModeration({ verdict: 'abusive', confidence: 0.92 }).state).toBe('pending_review');
  });
  it('publishes low-confidence or ok content', () => {
    expect(decideModeration({ verdict: 'spam', confidence: 0.5 }).state).toBe('visible');
    expect(decideModeration({ verdict: 'ok', confidence: 1 }).state).toBe('visible');
    expect(decideModeration(null).state).toBe('visible');
  });
  it('heuristics catch promotional spam without AI', () => {
    expect(heuristicSpamSignal('Best loan offer call 9876543210 now')?.verdict).toBe('spam');
    expect(heuristicSpamSignal('Pothole near the school gate, very deep')).toBeNull();
  });
});

describe('complaint builder', () => {
  const text = buildComplaintText({
    publicCode: 'CS-26-001001', title: 'Deep pothole', description: 'Big pothole near the east exit.', categoryName: 'Pothole',
    severity: 'high', address: 'Andheri East', landmark: 'Sai Medical', locality: 'Andheri', city: 'Mumbai', state: 'Maharashtra',
    pincode: '400069', latitude: 19.1197, longitude: 72.8468, reportUrl: 'https://civicsense.example/issues/x', photoCount: 2, createdAt: '2026-11-29T10:00:00Z',
  }, { name: 'Brihanmumbai Municipal Corporation' }, { name: 'Roads & Traffic' });
  it('contains the facts an authority needs', () => {
    expect(text).toContain('Brihanmumbai Municipal Corporation, Roads & Traffic');
    expect(text).toContain('19.119700, 72.846800');
    expect(text).toContain('Nearest landmark: Sai Medical');
    expect(text).toContain('CS-26-001001');
  });
  it('contains no fabricated ticket or submission claim', () => {
    expect(text).not.toMatch(/ticket|submitted to/i);
  });
});

describe('validation', () => {
  it('only accepts evidence paths in the expected folder layout', () => {
    expect(EVIDENCE_PATH.test('evidence/0d8f0c8e-1111-4222-8333-444455556666/9a1b2c3d-1111-4222-8333-444455556666.jpg')).toBe(true);
    expect(EVIDENCE_PATH.test('evidence/../secrets.jpg')).toBe(false);
    expect(EVIDENCE_PATH.test('resolution/0d8f0c8e-1111-4222-8333-444455556666/a.jpg')).toBe(false);
  });
  it('rejects locations outside India', () => {
    const r = CreateReportSchema.safeParse({
      title: 'Broken streetlight here', description: 'The streetlight has not worked for two weeks now.', categorySlug: 'streetlight',
      severity: 'medium', location: { latitude: 51.5, longitude: -0.12, source: 'gps' },
    });
    expect(r.success).toBe(false);
  });
  it('accepts a valid minimal report', () => {
    const r = CreateReportSchema.safeParse({
      title: 'Broken streetlight here', description: 'The streetlight has not worked for two weeks now.', categorySlug: 'streetlight',
      severity: 'medium', location: { latitude: 18.52, longitude: 73.85, source: 'map' },
    });
    expect(r.success).toBe(true);
  });
});

describe('geocoder normalisation', () => {
  it('extracts Indian address parts and detects national highways', () => {
    const p = normalisePlace({
      lat: '19.0', lon: '72.9', display_name: 'NH 48, Kurla, Mumbai',
      address: { road: 'NH 48', suburb: 'Kurla', city: 'Mumbai', state_district: 'Mumbai Suburban', state: 'Maharashtra', postcode: '400 070', country_code: 'in' },
    });
    expect(p.city).toBe('Mumbai');
    expect(p.pincode).toBe('400070');
    expect(p.isNationalHighway).toBe(true);
  });
});

describe('landmark label', () => {
  it('does not double the preposition', async () => {
    const { landmarkLabel } = await import('@/lib/format');
    expect(landmarkLabel('near Andheri station west exit')).toBe('Near Andheri station west exit');
    expect(landmarkLabel('opposite City Hospital')).toBe('Opposite City Hospital');
    expect(landmarkLabel('Sai Medical')).toBe('Near Sai Medical');
    expect(landmarkLabel('Nearby bakery')).toBe('Near Nearby bakery');
    expect(landmarkLabel('under the Ameerpet metro station')).toBe('Under the Ameerpet metro station');
    expect(landmarkLabel('Between gate 2 and the market')).toBe('Between gate 2 and the market');
    expect(landmarkLabel('Atrium mall')).toBe('Near Atrium mall');
  });
});
