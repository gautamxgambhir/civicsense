import { describe, expect, it } from 'vitest';

/**
 * Live calls to Gemini. Opt-in: LIVE_AI=1 GEMINI_API_KEY=... npx vitest run tests/live-ai.test.ts
 * Verifies the real provider honours the JSON contract and that failures degrade cleanly.
 */
const live = process.env.LIVE_AI === '1' && Boolean(process.env.GEMINI_API_KEY);

const categories = [
  { slug: 'pothole', name: 'Pothole', description: 'Potholes on roads' },
  { slug: 'waste', name: 'Garbage & waste', description: 'Uncollected garbage' },
  { slug: 'streetlight', name: 'Streetlight', description: 'Streetlights not working' },
  { slug: 'water_leakage', name: 'Water leakage', description: 'Leaking pipelines' },
  { slug: 'other', name: 'Other', description: 'Anything else' },
].map((c, i) => ({ ...c, icon: 'x', color: '#fff', department_type: 'general', default_severity: 'medium' as const, sla_days: 7, keywords: [], sort_order: i, is_active: true }));

describe.skipIf(!live)('live Gemini', () => {
  it('classifies and structures a messy report without inventing facts', async () => {
    const { analyzeIntake } = await import('@/lib/ai/tasks');
    const res = await analyzeIntake({
      title: '',
      description: 'there is a big gaddha on the road near my building its been 2 weeks, bikes are falling at night because no light also',
      userCategory: null,
      categories, subcategories: [],
      place: { address: 'Linking Road', city: 'Mumbai', state: 'Maharashtra' },
      images: [],
    });
    if (!res.ok) console.warn('AI unavailable during test:', res.error);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.category_slug).toBe('pothole');
    expect(['high', 'critical', 'medium']).toContain(res.data.severity);
    expect(res.data.moderation.verdict).toBe('ok');
    expect(res.data.image_findings).toEqual([]);
    expect(res.data.suggested_title.length).toBeGreaterThan(5);
  }, 60_000);

  it('refines Hinglish into a formal complaint without inventing facts', async () => {
    const { refineDescription } = await import('@/lib/ai/tasks');
    const res = await refineDescription({
      description: 'bhai road pe bada gaddha hai 2 hafte se, raat ko bikes gir rahi hain kyunki light bhi nahi hai',
      title: '', categoryName: 'Pothole',
      place: { address: 'Linking Road, Bandra West', landmark: 'opposite the bus stop' },
      images: [],
    });
    if (!res.ok) console.warn('AI unavailable during test:', res.error);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const t = res.data.formal_text;
    console.log('\n--- refined ---\n' + t + '\n---------------');
    expect(t.toLowerCase()).toContain('pothole');
    expect(t).not.toMatch(/gaddha|bhai/i);
    // No numbers beyond the "2 weeks" the citizen gave
    expect((t.match(/\d+/g) ?? []).filter((n) => n !== '2')).toEqual([]);
  }, 60_000);

  it('flags obvious spam', async () => {
    const { moderateText } = await import('@/lib/ai/tasks');
    const res = await moderateText('BUY CHEAP FOLLOWERS NOW!!! visit http://spam.example http://spam2.example best price guaranteed', 'comment');
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.verdict).toBe('spam');
  }, 60_000);

  it('returns a failure result (not fake output) when every model is unavailable', async () => {
    process.env.GEMINI_MODELS = 'model-that-does-not-exist-1,model-that-does-not-exist-2';
    const { vi } = await import('vitest');
    vi.resetModules();
    const { moderateText } = await import('@/lib/ai/tasks');
    const res = await moderateText('test', 'comment');
    expect(res.ok).toBe(false);
  }, 60_000);
});
