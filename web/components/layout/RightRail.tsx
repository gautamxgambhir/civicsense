'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BarChart3, CheckCircle2, MapPin, TrendingUp } from 'lucide-react';
import { fetchCategoryCounts, fetchFeed, fetchPlatformStats, fetchRecentlyResolved } from '@/lib/data/client';
import { useCategories } from '@/components/providers/CategoriesProvider';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { placeLabel, timeAgo } from '@/lib/format';
import type { FeedItem } from '@/lib/types';

type Resolved = Awaited<ReturnType<typeof fetchRecentlyResolved>>;
type Counts = Awaited<ReturnType<typeof fetchCategoryCounts>>;
type Stats = Awaited<ReturnType<typeof fetchPlatformStats>>;

function Panel({ title, icon, children, footer }: { title: string; icon: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <section className="card overflow-hidden">
      <h3 className="px-4 py-2.5 border-b border-border-subtle flex items-center gap-2 text-sm font-semibold">{icon}{title}</h3>
      {children}
      {footer && <div className="px-4 py-2 border-t border-border-subtle text-xs">{footer}</div>}
    </section>
  );
}

/** Every number here comes from the database; empty data renders an honest empty line. */
export function RightRail() {
  const { bySlug } = useCategories();
  const [trending, setTrending] = useState<FeedItem[] | null>(null);
  const [resolved, setResolved] = useState<Resolved | null>(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    Promise.all([fetchFeed({ tab: 'trending', limit: 5 }), fetchRecentlyResolved(4), fetchCategoryCounts(30), fetchPlatformStats()])
      .then(([t, r, c, s]) => {
        setTrending(t);
        setResolved(r);
        setCounts(c);
        setStats(s);
      })
      .catch(() => setFailed(true));
  }, []);

  if (failed) return <p className="text-xs text-text-muted px-2">Community stats are unavailable right now.</p>;
  const loading = trending === null;
  const total = counts?.reduce((a, c) => a + Number(c.total), 0) ?? 0;

  return (
    <>
      {stats && Number(stats.total_reports) > 0 && (
        <section className="grid grid-cols-3 card divide-x divide-border-subtle text-center">
          {[
            ['Reports', stats.total_reports],
            ['Open', stats.open_reports],
            ['Fixed', stats.resolved_reports],
          ].map(([label, v]) => (
            <div key={label as string} className="py-3">
              <div className="text-lg font-bold tabular-nums">{Number(v).toLocaleString('en-IN')}</div>
              <div className="text-[10px] uppercase tracking-wide text-text-muted">{label}</div>
            </div>
          ))}
        </section>
      )}

      <Panel title="Trending this week" icon={<TrendingUp className="w-4 h-4 text-civic-400" aria-hidden />} footer={<Link href="/explore?sort=trending" className="text-civic-400 hover:text-civic-300">See all →</Link>}>
        {loading ? (
          <div className="p-4 space-y-2 animate-pulse">{[1, 2, 3].map((i) => <div key={i} className="h-8 bg-base-700 rounded" />)}</div>
        ) : trending!.length === 0 ? (
          <p className="px-4 py-3 text-xs text-text-muted">No activity this week yet. Support or discuss a report to get it trending.</p>
        ) : (
          <ol className="divide-y divide-border-subtle">
            {trending!.map((t, i) => (
              <li key={t.id}>
                <Link href={`/issues/${t.id}`} className="flex gap-3 px-4 py-2.5 hover:bg-base-700/50 group">
                  <span className="text-xs font-mono text-text-muted w-4">{i + 1}.</span>
                  <span className="min-w-0">
                    <span className="block text-xs font-medium line-clamp-2 group-hover:text-civic-300">{t.title}</span>
                    <span className="block text-[10px] text-text-muted mt-0.5">{placeLabel(t)} · {t.support_count} supporters</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      {resolved && resolved.length > 0 && (
        <Panel title="Recently fixed" icon={<CheckCircle2 className="w-4 h-4 text-green-600 dark:text-green-400" aria-hidden />}>
          <ul className="divide-y divide-border-subtle">
            {resolved.map((r) => (
              <li key={r.id}>
                <Link href={`/issues/${r.id}`} className="flex gap-2.5 px-4 py-2.5 hover:bg-base-700/50 group">
                  <CheckCircle2 className="w-3.5 h-3.5 text-green-600 dark:text-green-400 mt-0.5 flex-shrink-0" aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium line-clamp-2 group-hover:text-civic-300">{r.title}</span>
                    <span className="flex items-center gap-1 text-[10px] text-text-muted mt-0.5"><MapPin className="w-3 h-3" aria-hidden />{placeLabel(r)} · {timeAgo(r.resolved_at)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Last 30 days by category" icon={<BarChart3 className="w-4 h-4 text-text-muted" aria-hidden />}>
        {!counts || counts.length === 0 ? (
          <p className="px-4 py-3 text-xs text-text-muted">No reports in the last 30 days.</p>
        ) : (
          <div className="p-4 space-y-2.5">
            {counts.slice(0, 6).map((c) => {
              const cat = bySlug(c.category_slug);
              const pct = total ? Math.round((Number(c.total) / total) * 100) : 0;
              return (
                <Link key={c.category_slug} href={`/explore?category=${c.category_slug}`} className="block group">
                  <div className="flex items-center gap-2 text-xs mb-1">
                    <CategoryIcon icon={cat?.icon} color={cat?.color} className="w-3.5 h-3.5" />
                    <span className="text-text-secondary group-hover:text-text-primary truncate">{cat?.name ?? c.category_slug}</span>
                    <span className="ml-auto font-mono text-[10px] text-text-muted">{c.total}{Number(c.resolved_count) > 0 ? ` · ${c.resolved_count} fixed` : ''}</span>
                  </div>
                  <div className="h-1 bg-base-700 rounded-full overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: cat?.color ?? '#2DD4BF', opacity: 0.7 }} /></div>
                </Link>
              );
            })}
          </div>
        )}
      </Panel>

      <div className="px-2 text-[11px] text-text-muted leading-relaxed space-x-2">
        <Link href="/about" className="hover:text-text-muted">How CivicSense works</Link>
        <Link href="/authorities" className="hover:text-text-muted">Authorities</Link>
        <Link href="/privacy" className="hover:text-text-muted">Privacy</Link>
      </div>
    </>
  );
}
