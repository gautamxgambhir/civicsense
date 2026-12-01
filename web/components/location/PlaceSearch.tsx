'use client';

import { useEffect, useRef, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import { Spinner } from '@/components/ui/primitives';

export interface PlaceResult {
  latitude: number;
  longitude: number;
  displayName: string;
  locality: string | null;
  city: string | null;
  state: string | null;
}

/** Debounced place search (India) via the server geocoding proxy. */
export function PlaceSearch({ onPick, placeholder = 'Search a locality, landmark or address', near }: { onPick: (p: PlaceResult) => void; placeholder?: string; near?: { lat: number; lng: number } | null }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    clearTimeout(timer.current);
    if (q.trim().length < 3) {
      setResults([]);
      return;
    }
    timer.current = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ q });
        if (near) {
          params.set('lat', String(near.lat));
          params.set('lng', String(near.lng));
        }
        const res = await fetch(`/api/geo/search?${params}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        setResults(json.places ?? []);
        setOpen(true);
      } catch (err) {
        setError((err as Error).message || 'Search failed');
      } finally {
        setLoading(false);
      }
    }, 450);
    return () => clearTimeout(timer.current);
  }, [q, near]);

  return (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted" aria-hidden />
      <input
        type="search"
        className="input pl-9 pr-9"
        placeholder={placeholder}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => results.length && setOpen(true)}
        aria-label={placeholder}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls="place-search-results"
        aria-autocomplete="list"
      />
      {loading && <Spinner className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted" />}
      {error && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{error}</p>}
      {open && results.length > 0 && (
        <ul id="place-search-results" role="listbox" className="absolute z-30 mt-1 w-full bg-base-750 border border-border-default rounded-md shadow-lg max-h-64 overflow-y-auto">
          {results.map((r, i) => (
            <li key={`${r.latitude},${r.longitude},${i}`}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => {
                  onPick(r);
                  setOpen(false);
                  setQ(r.locality || r.city || r.displayName.split(',')[0]);
                }}
                className="w-full flex items-start gap-2 px-3 py-2 text-left text-sm hover:bg-base-700"
              >
                <MapPin className="w-3.5 h-3.5 text-civic-400 mt-0.5 flex-shrink-0" aria-hidden />
                <span className="line-clamp-2 text-text-secondary">{r.displayName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && !loading && q.trim().length >= 3 && results.length === 0 && !error && (
        <p className="text-xs text-text-muted mt-1">No places found. Try a nearby landmark or drop a pin on the map.</p>
      )}
    </div>
  );
}
