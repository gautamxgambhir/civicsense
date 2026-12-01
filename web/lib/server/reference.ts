import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RegistryEntry } from '@/lib/authority/router';
import type { Authority, AuthorityDepartment, AuthorityIntegration, Category, Subcategory } from '@/lib/types';

const TTL = 5 * 60 * 1000;
let categoriesCache: { at: number; categories: Category[]; subcategories: Subcategory[] } | null = null;
let registryCache: { at: number; entries: RegistryEntry[] } | null = null;

export async function loadCategories(db: SupabaseClient) {
  if (categoriesCache && Date.now() - categoriesCache.at < TTL) return categoriesCache;
  const [cats, subs] = await Promise.all([
    db.from('categories').select('*').eq('is_active', true).order('sort_order'),
    db.from('subcategories').select('*').order('sort_order'),
  ]);
  if (cats.error) throw new Error(`Could not load categories: ${cats.error.message}`);
  if (subs.error) throw new Error(`Could not load subcategories: ${subs.error.message}`);
  categoriesCache = { at: Date.now(), categories: cats.data as Category[], subcategories: subs.data as Subcategory[] };
  return categoriesCache;
}

/** AuthorityRegistry: authorities with their departments and integrations, from the database. */
export async function loadRegistry(service: SupabaseClient): Promise<RegistryEntry[]> {
  if (registryCache && Date.now() - registryCache.at < TTL) return registryCache.entries;
  const [a, d, i] = await Promise.all([
    service.from('authorities').select('*').eq('is_active', true),
    service.from('authority_departments').select('*').eq('is_active', true),
    service.from('authority_integrations').select('*').eq('is_enabled', true),
  ]);
  if (a.error || d.error || i.error) {
    throw new Error(`Could not load authority registry: ${(a.error ?? d.error ?? i.error)?.message}`);
  }
  const depts = d.data as AuthorityDepartment[];
  const ints = i.data as AuthorityIntegration[];
  const entries = (a.data as Authority[]).map((authority) => ({
    authority,
    departments: depts.filter((x) => x.authority_id === authority.id),
    integrations: ints.filter((x) => x.authority_id === authority.id),
  }));
  registryCache = { at: Date.now(), entries };
  return entries;
}
