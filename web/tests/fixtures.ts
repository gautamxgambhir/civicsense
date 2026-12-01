import type { RegistryEntry } from '@/lib/authority/router';
import type { Authority, AuthorityDepartment, AuthorityIntegration } from '@/lib/types';

let n = 0;
const id = () => `00000000-0000-0000-0000-${String(++n).padStart(12, '0')}`;

function authority(p: Partial<Authority> & Pick<Authority, 'slug' | 'short_name' | 'level'>): Authority {
  return {
    id: id(), name: p.short_name, state: null, district: null, cities: [], jurisdiction_note: '',
    website_url: `https://${p.slug}.example.gov.in/`, helpline: null, email: null, is_fallback: false,
    is_active: true, contact_verified_at: null, ...p,
  };
}
function dept(a: Authority, name: string, type: string, handles: string[]): AuthorityDepartment {
  return { id: id(), authority_id: a.id, name, department_type: type, handles_categories: handles, email: null, helpline: null, is_active: true };
}
function portal(a: Authority, priority = 10): AuthorityIntegration {
  return {
    id: id(), authority_id: a.id, adapter_key: 'web_portal', method: 'web_portal', label: 'Portal', official_url: a.website_url,
    api_endpoint: null, requires_auth: false, auth_type: null, required_fields: [], status_mapping: {}, supports_status_sync: false,
    config: {}, is_enabled: true, priority, notes: '',
  };
}

const ALL = ['pothole', 'road_damage', 'water_leakage', 'water_supply', 'drainage', 'flooding', 'waste', 'sanitation', 'streetlight', 'signage', 'traffic', 'tree_hazard', 'public_infrastructure', 'other'];

/** Mirrors the shape of supabase/migrations/..._reference_data.sql for a few cities. */
export function buildRegistry(): RegistryEntry[] {
  const cpgrams = authority({ slug: 'cpgrams', short_name: 'CPGRAMS', level: 'national', is_fallback: true });
  const nhai = authority({ slug: 'nhai', short_name: 'NHAI', level: 'national' });
  const mcgm = authority({ slug: 'mcgm', short_name: 'BMC', level: 'municipal_corporation', state: 'Maharashtra', cities: ['mumbai', 'greater mumbai', 'bombay', 'mumbai suburban'] });
  const gba = authority({ slug: 'gba', short_name: 'GBA / BBMP', level: 'municipal_corporation', state: 'Karnataka', cities: ['bengaluru', 'bangalore', 'bengaluru urban'] });
  const bwssb = authority({ slug: 'bwssb', short_name: 'BWSSB', level: 'state_utility', state: 'Karnataka', cities: ['bengaluru', 'bangalore', 'bengaluru urban'] });
  const mcd = authority({ slug: 'mcd', short_name: 'MCD', level: 'municipal_corporation', state: 'Delhi', cities: ['delhi', 'new delhi', 'south delhi'] });
  const dtp = authority({ slug: 'delhi-traffic-police', short_name: 'Delhi Traffic Police', level: 'traffic_police', state: 'Delhi', cities: ['delhi', 'new delhi', 'south delhi'] });
  const pmc = authority({ slug: 'pmc', short_name: 'PMC', level: 'municipal_corporation', state: 'Maharashtra', cities: ['pune', 'poona'] });

  return [
    { authority: cpgrams, departments: [dept(cpgrams, 'Public Grievances', 'general', ALL)], integrations: [portal(cpgrams)] },
    { authority: nhai, departments: [dept(nhai, 'Highway Operations', 'roads', ['pothole', 'road_damage', 'signage'])], integrations: [portal(nhai)] },
    {
      authority: mcgm,
      departments: [
        dept(mcgm, 'Roads & Traffic', 'roads', ['pothole', 'road_damage', 'signage']),
        dept(mcgm, 'Hydraulic Engineering (Water Supply)', 'water', ['water_leakage', 'water_supply']),
        dept(mcgm, 'Solid Waste Management', 'sanitation', ['waste', 'sanitation']),
        dept(mcgm, 'Ward Office', 'general', ['traffic', 'public_infrastructure', 'other']),
      ],
      integrations: [portal(mcgm)],
    },
    {
      authority: gba,
      departments: [dept(gba, 'Road Infrastructure', 'roads', ['pothole', 'road_damage', 'signage']), dept(gba, 'Storm Water Drains', 'drainage', ['drainage', 'flooding'])],
      integrations: [portal(gba)],
    },
    { authority: bwssb, departments: [dept(bwssb, 'Water Supply', 'water', ['water_leakage', 'water_supply']), dept(bwssb, 'Sewerage', 'drainage', ['drainage'])], integrations: [portal(bwssb)] },
    { authority: mcd, departments: [dept(mcd, 'Zonal Office', 'general', ['traffic', 'public_infrastructure', 'other']), dept(mcd, 'Engineering (Roads)', 'roads', ['pothole', 'signage'])], integrations: [portal(mcd)] },
    { authority: dtp, departments: [dept(dtp, 'Traffic Management', 'traffic', ['traffic', 'signage'])], integrations: [portal(dtp)] },
    { authority: pmc, departments: [dept(pmc, 'Road Department', 'roads', ['pothole'])], integrations: [] },
  ];
}
