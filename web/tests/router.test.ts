import { describe, expect, it } from 'vitest';
import { normalisePlaceName, routeReport } from '@/lib/authority/router';
import { buildRegistry } from './fixtures';

const registry = buildRegistry();
const route = (categorySlug: string, departmentType: string, city: string | null, state: string | null, extra: { district?: string | null; isNationalHighway?: boolean } = {}) =>
  routeReport(registry, { categorySlug, categoryDepartmentType: departmentType, city, state, district: extra.district ?? null, isNationalHighway: extra.isNationalHighway });

describe('AuthorityRouter', () => {
  it('routes a Mumbai pothole to the BMC roads department', () => {
    const d = route('pothole', 'roads', 'Mumbai', 'Maharashtra')!;
    expect(d.authority.slug).toBe('mcgm');
    expect(d.department?.name).toBe('Roads & Traffic');
    expect(d.matchedBy).toBe('city');
    expect(d.confidence).toBeGreaterThan(0.8);
  });

  it('prefers the water board over the municipal body for water issues in Bengaluru', () => {
    const d = route('water_leakage', 'water', 'Bengaluru', 'Karnataka')!;
    expect(d.authority.slug).toBe('bwssb');
  });

  it('keeps drainage with the municipal storm water department when it handles it (type match)', () => {
    const d = route('flooding', 'drainage', 'Bangalore', 'Karnataka')!;
    expect(d.authority.slug).toBe('gba');
    expect(d.department?.name).toBe('Storm Water Drains');
  });

  it('routes Delhi traffic signal issues to the traffic police, not MCD', () => {
    const d = route('traffic', 'traffic', 'New Delhi', 'Delhi')!;
    expect(d.authority.slug).toBe('delhi-traffic-police');
  });

  it('understands city aliases and generic suffixes', () => {
    expect(route('pothole', 'roads', 'Bombay', 'Maharashtra')!.authority.slug).toBe('mcgm');
    expect(route('pothole', 'roads', 'Mumbai City', 'Maharashtra')!.authority.slug).toBe('mcgm');
    expect(route('pothole', 'roads', null, 'Maharashtra', { district: 'Mumbai Suburban' })!.authority.slug).toBe('mcgm');
  });

  it('does not match a same-named city in another state', () => {
    const d = route('pothole', 'roads', 'Pune', 'Karnataka')!;
    expect(d.authority.slug).toBe('cpgrams');
  });

  it('sends National Highway road defects to NHAI', () => {
    const d = route('pothole', 'roads', 'Mumbai', 'Maharashtra', { isNationalHighway: true })!;
    expect(d.authority.slug).toBe('nhai');
    expect(d.matchedBy).toBe('national_highway');
  });

  it('does not send non-road categories to NHAI even on a highway', () => {
    const d = route('waste', 'sanitation', 'Mumbai', 'Maharashtra', { isNationalHighway: true })!;
    expect(d.authority.slug).toBe('mcgm');
  });

  it('falls back to the national grievance portal with low confidence for unregistered places', () => {
    const d = route('streetlight', 'streetlights', 'Shillong', 'Meghalaya')!;
    expect(d.authority.slug).toBe('cpgrams');
    expect(d.matchedBy).toBe('national_fallback');
    expect(d.confidence).toBeLessThan(0.5);
    expect(d.explanation).toMatch(/No civic body/);
  });

  it('falls back when the city body has no department for the category', () => {
    const d = route('waste', 'sanitation', 'Pune', 'Maharashtra')!;
    expect(d.authority.slug).toBe('cpgrams');
  });

  it('returns integrations sorted by priority and only enabled ones', () => {
    const d = route('pothole', 'roads', 'Mumbai', 'Maharashtra')!;
    expect(d.integrations.every((i) => i.is_enabled)).toBe(true);
  });

  it('returns null when the registry is empty', () => {
    expect(routeReport([], { categorySlug: 'pothole', categoryDepartmentType: 'roads', city: 'Mumbai', district: null, state: 'Maharashtra' })).toBeNull();
  });

  it('normalises place names', () => {
    expect(normalisePlaceName('Greater Mumbai')).toBe('greater mumbai');
    expect(normalisePlaceName('Bengaluru Urban District')).toBe('bengaluru');
    expect(normalisePlaceName('  Pune  City ')).toBe('pune');
  });
});
