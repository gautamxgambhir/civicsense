'use client';

import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Info, Phone } from 'lucide-react';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { useCategories } from '@/components/providers/CategoriesProvider';
import { ErrorState, Spinner } from '@/components/ui/primitives';
import { fetchAuthorities } from '@/lib/data/client';
import { errorMessage } from '@/lib/format';

type Row = Awaited<ReturnType<typeof fetchAuthorities>>[number];

const LEVEL_LABEL: Record<string, string> = {
  national: 'National', state_department: 'State department', state_utility: 'State utility / board',
  municipal_corporation: 'Municipal corporation', municipal_council: 'Municipal council',
  development_authority: 'Development authority', traffic_police: 'Traffic police', other: 'Other',
};

export default function AuthoritiesPage() {
  const { bySlug } = useCategories();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    fetchAuthorities().then(setRows).catch((err) => setError(errorMessage(err, 'Could not load authorities.')));
  }, []);

  const groups = useMemo(() => {
    const filtered = (rows ?? []).filter((a) => !q || `${a.name} ${a.short_name} ${a.state ?? ''} ${a.cities.join(' ')}`.toLowerCase().includes(q.toLowerCase()));
    const map = new Map<string, Row[]>();
    for (const a of filtered) {
      const k = a.state ?? 'National';
      map.set(k, [...(map.get(k) ?? []), a]);
    }
    return Array.from(map.entries()).sort(([a], [b]) => (a === 'National' ? -1 : b === 'National' ? 1 : a.localeCompare(b)));
  }, [rows, q]);

  return (
    <CommunityLayout>
      <h1 className="text-[24px] leading-tight tracking-tight font-bold">Authority registry</h1>
      <p className="text-xs text-text-muted mt-0.5">Civic bodies CivicSense can route reports to, what they handle, and how reports reach them.</p>
      <div className="mt-3 rounded-md border border-sky-500/25 bg-sky-500/5 p-3 text-xs text-sky-700 dark:text-sky-100 flex gap-2">
        <Info className="w-4 h-4 flex-shrink-0" aria-hidden />
        <p>None of these bodies currently offers a public API for filing complaints, so CivicSense does not submit on your behalf. It prepares the complaint, links the official channel, and tracks the reference number you receive. Contact details link to each body’s official website and should be confirmed there.</p>
      </div>
      <input className="input mt-3" placeholder="Filter by city, state or name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter authorities" />
      {error ? <div className="mt-3"><ErrorState message={error} /></div> : !rows ? <div className="mt-4"><Spinner /></div> : (
        <div className="mt-4 space-y-5">
          {groups.map(([state, list]) => (
            <section key={state}>
              <h2 className="text-[16px] font-semibold text-text-primary mb-2.5 mt-1">{state}</h2>
              <div className="space-y-2">
                {list.map((a) => (
                  <article key={a.id} className="card p-3">
                    <div className="flex flex-wrap items-start gap-2">
                      <div className="flex-1 min-w-0">
                        <h3 className="text-[15px] font-semibold">{a.name} <span className="text-text-muted font-normal">({a.short_name})</span></h3>
                        <p className="text-[13px] text-text-muted">{LEVEL_LABEL[a.level]}{a.cities.length ? ` · ${a.cities.slice(0, 3).join(', ')}` : ''}</p>
                      </div>
                      <div className="flex gap-1.5">
                        {a.website_url && <a href={a.website_url} target="_blank" rel="noopener noreferrer" className="btn-outline-sm"><ExternalLink className="w-3.5 h-3.5" /> Website</a>}
                        {a.helpline && <a href={`tel:${a.helpline}`} className="btn-ghost-sm"><Phone className="w-3.5 h-3.5" /> {a.helpline}</a>}
                      </div>
                    </div>
                    <p className="text-xs text-text-secondary mt-2">{a.jurisdiction_note}</p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {Array.from(new Set(a.departments.flatMap((d) => d.handles_categories))).map((slug) => (
                        <span key={slug} className="text-[12px] px-2.5 py-0.5 rounded-full bg-base-700 text-text-secondary">{bySlug(slug)?.name ?? slug}</span>
                      ))}
                    </div>
                    {!a.contact_verified_at && <p className="text-[12px] text-text-muted mt-2.5">Contact details not yet verified by CivicSense staff.</p>}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </CommunityLayout>
  );
}
