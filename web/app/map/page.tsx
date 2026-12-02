'use client';

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowUp, LocateFixed, X } from 'lucide-react';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { useCategories } from '@/components/providers/CategoriesProvider';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { Select, statusFilterOptions } from '@/components/ui/Select';
import { SeverityTag, Spinner, StatusBadge } from '@/components/ui/primitives';
import { PlaceSearch } from '@/components/location/PlaceSearch';
import { useViewerArea } from '@/components/location/useLocation';
import { STATUS_FILTERS } from '@/lib/domain/status';
import type { MapRow } from '@/components/map/ReportsMap';
import type { Severity } from '@/lib/types';

const ReportsMap = dynamic(() => import('@/components/map/ReportsMap'), {
  ssr: false,
  loading: () => <div className="w-full h-full bg-base-800 flex items-center justify-center text-xs text-text-muted">Loading map…</div>,
});

export default function MapPage() {
  const { categories, bySlug } = useCategories();
  const area = useViewerArea();
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<MapRow | null>(null);
  const [state, setState] = useState<{ loading: boolean; error: string | null; count: number }>({ loading: true, error: null, count: 0 });
  const [fly, setFly] = useState<{ lat: number; lng: number; zoom: number; nonce: number } | null>(null);
  const [center, setCenter] = useState<{ lat: number; lng: number; zoom: number } | null>(null);

  useEffect(() => {
    // Wait one tick for a stored viewer area so the map opens on it
    const t = setTimeout(() => setCenter((c) => c ?? (area.point ? { lat: area.point.lat, lng: area.point.lng, zoom: 13 } : { lat: 22.5, lng: 79, zoom: 5 })), 50);
    return () => clearTimeout(t);
  }, [area.point]);

  useEffect(() => {
    if (area.point && area.point.source === 'gps') setFly({ lat: area.point.lat, lng: area.point.lng, zoom: 14, nonce: Date.now() });
  }, [area.point]);

  const onState = useCallback((s: typeof state) => setState(s), []);
  const cat = selected?.category_slug ? bySlug(selected.category_slug) : undefined;

  return (
    <CommunityLayout wide>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="mr-auto">
            <h1 className="text-[24px] leading-tight tracking-tight font-bold">Map</h1>
            <p className="text-xs text-text-muted" aria-live="polite">
              {state.loading ? 'Loading…' : state.error ? state.error : state.count === 0 ? 'No public reports in this area yet.' : `${state.count} report${state.count === 1 ? '' : 's'} in view`}
            </p>
          </div>
          <Select size="sm" className="!w-[200px]" value={category} onChange={setCategory} ariaLabel="Category" menuWidth={270}
            options={[{ value: '', label: 'All categories' }, ...categories.map((c) => ({ value: c.slug, label: c.name, icon: <CategoryIcon icon={c.icon} className="w-4 h-4 text-text-muted" /> }))]} />
          <Select size="sm" className="!w-[150px]" value={status} onChange={setStatus} ariaLabel="Status" menuWidth={190}
            options={statusFilterOptions(STATUS_FILTERS)} />
          <button className="btn-outline-sm" onClick={area.locate} disabled={area.status === 'locating'}>{area.status === 'locating' ? <Spinner /> : <LocateFixed className="w-3.5 h-3.5" />} Near me</button>
        </div>
        <div className="sm:max-w-sm"><PlaceSearch placeholder="Jump to a place" onPick={(p) => setFly({ lat: p.latitude, lng: p.longitude, zoom: 15, nonce: Date.now() })} /></div>
        {area.status === 'denied' && <p className="text-xs text-amber-700 dark:text-amber-300">Location permission is off. Search for a place instead.</p>}

        <div className="relative h-[calc(100vh-15rem)] min-h-[420px] rounded-md overflow-hidden border border-border-default">
          {center && <ReportsMap category={category} status={status} center={center} flyTarget={fly} selectedId={selected?.id ?? null} onSelect={setSelected} onState={onState} />}
          {state.loading && <div className="absolute top-2 right-2 z-[500] bg-base-900/90 rounded px-2 py-1 text-[12px] flex items-center gap-1.5"><Spinner className="w-3 h-3" /> Updating</div>}
          <div className="absolute bottom-2 left-2 z-[500] bg-base-900/90 rounded px-2.5 py-1.5 text-[12px] text-text-secondary flex gap-3" aria-label="Legend">
            {[['Open', '#60A5FA'], ['In progress', '#FBBF24'], ['Resolved', '#34D399'], ['Closed', '#6B7280']].map(([l, c]) => (
              <span key={l} className="flex items-center gap-1"><span className="w-2 h-2 rounded-full" style={{ background: c }} />{l}</span>
            ))}
          </div>
          {selected && selected.id && (
            <div className="absolute z-[600] left-2 right-2 bottom-10 sm:left-auto sm:right-3 sm:top-3 sm:bottom-auto sm:w-80 card shadow-lg p-3">
              <button className="absolute top-2 right-2 p-1 text-text-muted hover:text-text-primary" onClick={() => setSelected(null)} aria-label="Close preview"><X className="w-4 h-4" /></button>
              <div className="flex items-center gap-1.5 text-xs text-text-muted pr-6">
                <CategoryIcon icon={cat?.icon} color={cat?.color} className="w-3.5 h-3.5" /> {cat?.name}
                {selected.severity && <><span>·</span><SeverityTag severity={selected.severity as Severity} /></>}
              </div>
              <p className="text-sm font-semibold mt-1.5 line-clamp-2">{selected.title}</p>
              <div className="flex items-center gap-2 mt-2">
                {selected.status && <StatusBadge status={selected.status} />}
                <span className="text-xs text-text-muted inline-flex items-center gap-1"><ArrowUp className="w-3 h-3" /> {selected.support_count}</span>
                <Link href={`/issues/${selected.id}`} className="btn-primary-sm ml-auto">Open</Link>
              </div>
            </div>
          )}
        </div>
        <p className="text-[12px] text-text-muted">Pins show the reported location of public civic issues. Reporter locations are never shown.</p>
      </div>
    </CommunityLayout>
  );
}
