import type { Authority, AuthorityDepartment, AuthorityIntegration } from '@/lib/types';

/**
 * AuthorityRouter — picks the responsible authority + department for a report
 * from the AuthorityRegistry (database rows), using location and category.
 * Pure function: no I/O, fully unit tested.
 */

export interface RegistryEntry {
  authority: Authority;
  departments: AuthorityDepartment[];
  integrations: AuthorityIntegration[];
}

export interface RoutingInput {
  categorySlug: string;
  categoryDepartmentType: string;
  city: string | null;
  district: string | null;
  state: string | null;
  isNationalHighway?: boolean;
}

export type MatchLevel = 'national_highway' | 'city' | 'district' | 'state' | 'national_fallback';

export interface RouteDecision {
  authority: Authority;
  department: AuthorityDepartment | null;
  integrations: AuthorityIntegration[];
  matchedBy: MatchLevel;
  confidence: number;
  explanation: string;
  alternatives: { authority: Authority; department: AuthorityDepartment | null; matchedBy: MatchLevel }[];
}

const ROAD_CATEGORIES = new Set(['pothole', 'road_damage', 'signage']);

/** Lower-case, strip punctuation and generic suffixes so "Greater Mumbai", "Mumbai City" etc. compare. */
export function normalisePlaceName(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\b(municipal corporation|corporation|city|district|urban|rural)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cityMatches(authority: Authority, input: RoutingInput): boolean {
  const names = authority.cities.map(normalisePlaceName);
  const candidates = [input.city, input.district].map(normalisePlaceName).filter(Boolean);
  return candidates.some((c) => names.includes(c));
}

function stateMatches(authority: Authority, input: RoutingInput): boolean {
  return Boolean(authority.state && input.state && normalisePlaceName(authority.state) === normalisePlaceName(input.state));
}

function pickDepartment(entry: RegistryEntry, input: RoutingInput): AuthorityDepartment | null {
  const active = entry.departments.filter((d) => d.is_active && d.handles_categories.includes(input.categorySlug));
  if (active.length === 0) return null;
  // Prefer a department whose type matches the category's department type
  return active.find((d) => d.department_type === input.categoryDepartmentType) ?? active[0];
}

/** Specialised bodies (water boards, traffic police) beat general municipal departments for their own domain. */
function specialisationBonus(entry: RegistryEntry, dept: AuthorityDepartment, input: RoutingInput): number {
  const level = entry.authority.level;
  if ((level === 'state_utility' || level === 'traffic_police') && dept.department_type === input.categoryDepartmentType) return 0.5;
  if (dept.department_type === input.categoryDepartmentType) return 0.25;
  return 0;
}

export function routeReport(registry: RegistryEntry[], input: RoutingInput): RouteDecision | null {
  const scored: { entry: RegistryEntry; dept: AuthorityDepartment | null; matchedBy: MatchLevel; score: number }[] = [];

  for (const entry of registry) {
    if (!entry.authority.is_active) continue;
    const dept = pickDepartment(entry, input);
    if (!dept) continue;
    const a = entry.authority;

    if (a.slug === 'nhai' || (a.level === 'national' && !a.is_fallback)) {
      if (input.isNationalHighway && ROAD_CATEGORIES.has(input.categorySlug)) {
        scored.push({ entry, dept, matchedBy: 'national_highway', score: 10 });
      }
      continue;
    }
    if (a.is_fallback) {
      scored.push({ entry, dept, matchedBy: 'national_fallback', score: 0 });
      continue;
    }
    if (cityMatches(a, input) && (!a.state || !input.state || stateMatches(a, input))) {
      scored.push({ entry, dept, matchedBy: 'city', score: 5 + specialisationBonus(entry, dept, input) });
    } else if (a.district && input.district && normalisePlaceName(a.district) === normalisePlaceName(input.district)) {
      scored.push({ entry, dept, matchedBy: 'district', score: 3 + specialisationBonus(entry, dept, input) });
    } else if (stateMatches(a, input) && a.cities.length === 0) {
      scored.push({ entry, dept, matchedBy: 'state', score: 2 + specialisationBonus(entry, dept, input) });
    }
  }

  if (scored.length === 0) return null;
  scored.sort((x, y) => y.score - x.score);
  const best = scored[0];
  const confidence: Record<MatchLevel, number> = {
    national_highway: 0.75, city: 0.9, district: 0.7, state: 0.55, national_fallback: 0.3,
  };
  const place = [input.city, input.state].filter(Boolean).join(', ') || 'this location';
  const explanation =
    best.matchedBy === 'national_fallback'
      ? `No civic body for ${place} is registered in CivicSense yet, so the national grievance portal is suggested.`
      : best.matchedBy === 'national_highway'
        ? `The location appears to be on a National Highway, which is maintained by ${best.entry.authority.short_name}.`
        : `${best.entry.authority.short_name}${best.dept ? ` (${best.dept.name})` : ''} handles ${input.categorySlug.replace(/_/g, ' ')} issues in ${place}.`;

  return {
    authority: best.entry.authority,
    department: best.dept,
    integrations: best.entry.integrations.filter((i) => i.is_enabled).sort((a, b) => a.priority - b.priority),
    matchedBy: best.matchedBy,
    confidence: confidence[best.matchedBy],
    explanation,
    alternatives: scored.slice(1, 4).map((s) => ({ authority: s.entry.authority, department: s.dept, matchedBy: s.matchedBy })),
  };
}
