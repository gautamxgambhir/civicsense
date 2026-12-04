import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { Category } from '@/lib/types';
import { fetchCategories } from '~/lib/data';
import { keys } from '~/lib/query';

/** Categories change rarely: fetched once per session and kept. */
export function useCategories() {
  const q = useQuery({ queryKey: keys.categories, queryFn: fetchCategories, staleTime: 60 * 60_000, gcTime: 24 * 60 * 60_000 });
  const categories = q.data?.categories ?? [];
  const subcategories = q.data?.subcategories ?? [];
  const bySlug = useCallback(
    (slug: string | null | undefined): Category | undefined => (slug ? q.data?.categories.find((c) => c.slug === slug) : undefined),
    [q.data],
  );
  return { categories, subcategories, bySlug, loading: q.isLoading, error: q.error, refetch: q.refetch };
}
