'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { fetchCategories } from '@/lib/data/client';
import type { Category, Subcategory } from '@/lib/types';

interface CategoriesState {
  categories: Category[];
  subcategories: Subcategory[];
  loading: boolean;
  error: string | null;
  bySlug: (slug: string | null | undefined) => Category | undefined;
}

const Ctx = createContext<CategoriesState | null>(null);

export function CategoriesProvider({ children }: { children: React.ReactNode }) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchCategories()
      .then((r) => {
        setCategories(r.categories);
        setSubcategories(r.subcategories);
      })
      .catch(() => setError('Could not load issue categories.'))
      .finally(() => setLoading(false));
  }, []);

  const value = useMemo<CategoriesState>(() => {
    const map = new Map(categories.map((c) => [c.slug, c]));
    return { categories, subcategories, loading, error, bySlug: (s) => (s ? map.get(s) : undefined) };
  }, [categories, subcategories, loading, error]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCategories() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useCategories must be used inside CategoriesProvider');
  return ctx;
}
