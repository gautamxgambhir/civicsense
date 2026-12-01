'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { LocateFixed, MapPin, PlusCircle, RotateCcw } from 'lucide-react';
import { fetchFeed, type FeedTab } from '@/lib/data/client';
import { cn, errorMessage } from '@/lib/format';
import { STATUS_FILTERS } from '@/lib/domain/status';
import { useCategories } from '@/components/providers/CategoriesProvider';
import { useAuth } from '@/components/providers/AuthProvider';
import { FeedCard } from '@/components/report/FeedCard';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { Select, statusFilterOptions } from '@/components/ui/Select';
import { EmptyState, ErrorState, FeedSkeleton, Spinner } from '@/components/ui/primitives';
import { PlaceSearch } from '@/components/location/PlaceSearch';
import { useViewerArea } from '@/components/location/useLocation';
import type { FeedItem } from '@/lib/types';

const PAGE = 15;
const TABS: { id: FeedTab; label: string; auth?: boolean }[] = [
  { id: 'latest', label: 'Latest' },
  { id: 'nearby', label: 'Near you' },
  { id: 'supported', label: 'Most supported' },
  { id: 'trending', label: 'Trending' },
  { id: 'following', label: 'Following', auth: true },
];
const RADII = [1, 3, 5, 10, 25];

interface Props {
  defaultTab?: FeedTab;
  showSearch?: boolean;
  heading: string;
  subheading: string;
}

export function Feed({ defaultTab = 'latest', showSearch, heading, subheading }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { user } = useAuth();
  const { categories } = useCategories();
  const area = useViewerArea();

  const tab = (params.get('sort') as FeedTab) || defaultTab;
  const category = params.get('category') ?? '';
  const status = params.get('status') ?? '';
  const q = params.get('q') ?? '';
  const radius = Number(params.get('r') ?? 5) || 5;

  const [items, setItems] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchDraft, setSearchDraft] = useState(q);
  const sentinel = useRef<HTMLDivElement>(null);
  const reqId = useRef(0);

  const needsArea = tab === 'nearby' && !area.point;
  const needsAuth = tab === 'following' && !user;

  const setParam = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    router.replace(`${pathname}${next.toString() ? `?${next}` : ''}`, { scroll: false });
  }, [params, pathname, router]);

  const load = useCallback(async (offset: number) => {
    const id = ++reqId.current;
    offset === 0 ? setLoading(true) : setLoadingMore(true);
    setError(null);
    try {
      const rows = await fetchFeed({
        tab, category, status, search: q, radiusKm: radius,
        lat: area.point?.lat, lng: area.point?.lng, limit: PAGE, offset,
      });
      if (id !== reqId.current) return;
      setItems((prev) => (offset === 0 ? rows : [...prev, ...rows.filter((r) => !prev.some((p) => p.id === r.id))]));
      setDone(rows.length < PAGE);
    } catch (err) {
      if (id === reqId.current) setError(errorMessage(err, 'Could not load reports.'));
    } finally {
      if (id === reqId.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [tab, category, status, q, radius, area.point]);

  useEffect(() => {
    if (needsArea || needsAuth) {
      setItems([]);
      setLoading(false);
      return;
    }
    load(0);
  }, [load, needsArea, needsAuth]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || done || loading) return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !loadingMore) load(items.length);
    }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [done, loading, loadingMore, items.length, load]);

  const filtered = Boolean(category || status || q);

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-xl font-semibold">{heading}</h1>
        <p className="text-sm text-text-muted mt-0.5">{subheading}</p>
      </div>

      {showSearch && (
        <form className="mb-3" role="search" onSubmit={(e) => { e.preventDefault(); setParam({ q: searchDraft.trim() || null }); }}>
          <input type="search" className="input" placeholder="Search titles, descriptions, localities…" value={searchDraft} onChange={(e) => setSearchDraft(e.target.value)} aria-label="Search reports" />
        </form>
      )}

      <div className="flex items-center gap-5 border-b border-border-default overflow-x-auto scrollbar-hide" role="tablist" aria-label="Sort feed">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setParam({ sort: t.id === defaultTab ? null : t.id })}
            className={cn('relative whitespace-nowrap pb-2.5 pt-1 text-sm font-medium transition-colors -mb-px border-b-2', tab === t.id ? 'border-civic-400 text-text-primary' : 'border-transparent text-text-muted hover:text-text-primary')}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2 mt-3 mb-4">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide flex-1 min-w-0 pr-6 [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]">
          <Chip active={!category} onClick={() => setParam({ category: null })}>All</Chip>
          {categories.map((c) => (
            <Chip key={c.slug} active={category === c.slug} onClick={() => setParam({ category: category === c.slug ? null : c.slug })}>
              <CategoryIcon icon={c.icon} className="w-3.5 h-3.5" /> {c.name}
            </Chip>
          ))}
        </div>
        <Select size="sm" className="!w-[150px] flex-shrink-0" value={status} onChange={(v) => setParam({ status: v || null })}
          ariaLabel="Filter by status" options={statusFilterOptions(STATUS_FILTERS)} menuWidth={190} />
      </div>

      {tab === 'nearby' && (
        <div className="mb-4 card p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <MapPin className="w-4 h-4 text-civic-400" aria-hidden />
            <span className="text-text-secondary">{area.point ? area.point.label : 'Choose your area to see nearby issues'}</span>
            <button className="btn-outline-sm ml-auto" onClick={area.locate} disabled={area.status === 'locating'}>
              {area.status === 'locating' ? <Spinner /> : <LocateFixed className="w-3.5 h-3.5" />} Use my location
            </button>
          </div>
          {(area.status === 'denied' || area.status === 'unavailable' || !area.point) && (
            <div>
              {area.status === 'denied' && <p className="text-xs text-amber-700 dark:text-amber-300 mb-1.5">Location permission is off. Search for your area instead.</p>}
              {area.status === 'unavailable' && <p className="text-xs text-amber-700 dark:text-amber-300 mb-1.5">Your location could not be determined. Search for your area instead.</p>}
              <PlaceSearch placeholder="Search your locality or city" onPick={(p) => area.setManual({ lat: p.latitude, lng: p.longitude, label: [p.locality, p.city].filter(Boolean).join(', ') || p.displayName.split(',')[0], source: 'manual' })} />
            </div>
          )}
          {area.point && (
            <div className="flex items-center gap-1.5 text-xs" role="group" aria-label="Radius">
              <span className="text-text-muted mr-1">Within</span>
              {RADII.map((r) => (
                <button key={r} onClick={() => setParam({ r: r === 5 ? null : String(r) })} aria-pressed={radius === r}
                  className={cn('px-2 py-0.5 rounded border', radius === r ? 'border-civic-400/50 text-civic-400 bg-civic-400/10' : 'border-border-default text-text-muted hover:text-text-primary')}>
                  {r} km
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {error ? (
        <ErrorState message={error} onRetry={() => load(0)} />
      ) : loading ? (
        <FeedSkeleton />
      ) : needsAuth ? (
        <EmptyState title="Sign in to see reports you follow" body="Follow reports to get their updates here and in your notifications." action={<Link href={`/login?next=${encodeURIComponent(pathname + '?sort=following')}`} className="btn-primary-sm">Sign in</Link>} />
      ) : needsArea ? null : items.length === 0 ? (
        <EmptyState
          title={
            tab === 'nearby' ? `No civic issues reported within ${radius} km yet.`
              : tab === 'following' ? 'You are not following any reports yet.'
                : tab === 'trending' ? 'Nothing is trending this week.'
                  : filtered ? 'No reports match these filters.' : 'No reports yet.'
          }
          body={tab === 'following' ? 'Open a report and choose “Follow” to track it here.' : 'Seen something that needs fixing? Be the first to report it.'}
          action={
            <>
              {filtered && <button className="btn-outline-sm" onClick={() => { setSearchDraft(''); setParam({ category: null, status: null, q: null }); }}><RotateCcw className="w-3.5 h-3.5" /> Clear filters</button>}
              <Link href="/issues/create" className="btn-primary-sm"><PlusCircle className="w-3.5 h-3.5" /> Report an issue</Link>
            </>
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => <FeedCard key={item.id} item={item} />)}
          <div ref={sentinel} className="py-6 text-center text-xs text-text-muted">
            {loadingMore ? <Spinner className="mx-auto" /> : done ? `That’s everything · ${items.length} report${items.length === 1 ? '' : 's'}` : (
              <button className="btn-ghost-sm" onClick={() => load(items.length)}>Load more</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={active}
      className={cn('flex-shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[13px] font-medium border transition-colors',
        active ? 'bg-text-primary border-text-primary text-base-800' : 'bg-base-800 border-border-default text-text-secondary hover:border-border-strong hover:text-text-primary')}>
      {children}
    </button>
  );
}
