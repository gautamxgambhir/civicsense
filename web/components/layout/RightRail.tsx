'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, BarChart3, CircleCheck, CircleDot, FileText, TrendingUp } from 'lucide-react';
import { fetchCategoryCounts, fetchFeed, fetchPlatformStats, fetchRecentlyResolved } from '@/lib/data/client';
import { useCategories } from '@/components/providers/CategoriesProvider';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { PreviewThumb } from '@/components/report/PreviewThumb';
import { placeLabel, timeAgo } from '@/lib/format';
import type { FeedItem } from '@/lib/types';

type Resolved = Awaited<ReturnType<typeof fetchRecentlyResolved>>;
type Counts = Awaited<ReturnType<typeof fetchCategoryCounts>>;
type Stats = Awaited<ReturnType<typeof fetchPlatformStats>>;

function Panel({ title, icon, children, footer, labelledBy }: { title: string; icon: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; labelledBy: string }) {
  return (
    <section className="card overflow-hidden" aria-labelledby={labelledBy}>
      <h2 id={labelledBy} className="mx-4 pt-4 pb-3 border-b border-border-subtle flex items-center gap-2.5 text-[15px] font-semibold">{icon}{title}</h2>
      {children}
      {footer && <div className="px-4 pb-4 pt-1">{footer}</div>}
    </section>
  );
}

function RankBadge({ n }: { n: number }) {
  return <span className="flex-shrink-0 w-6 h-6 mt-px rounded-full bg-civic-50 text-civic-400 text-[12px] font-semibold flex items-center justify-center tabular-nums" aria-hidden>{n}</span>;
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

  if (failed) return <p className="text-[13px] text-text-muted px-1">Community numbers are unavailable right now. Reload the page to try again.</p>;
  const loading = trending === null;
  const total = counts?.reduce((a, c) => a + Number(c.total), 0) ?? 0;

  const tiles = stats && Number(stats.total_reports) > 0 ? [
    { label: 'Reports', value: Number(stats.total_reports), icon: FileText },
    { label: 'Open', value: Number(stats.open_reports), icon: CircleDot },
    { label: 'Fixed', value: Number(stats.resolved_reports), icon: CircleCheck },
  ] : null;

  return (
    <>
      {tiles ? (
        <section aria-label="Reports across India" className="grid grid-cols-3 gap-2.5">
          {tiles.map(({ label, value, icon: Icon }) => (
            <div key={label} className="card px-2 pt-3 pb-2.5 flex flex-col items-center text-center">
              <span className="w-9 h-9 rounded-full bg-civic-50 text-civic-400 flex items-center justify-center" aria-hidden><Icon className="w-[18px] h-[18px]" strokeWidth={2.25} /></span>
              <span className="mt-1.5 text-[21px] leading-none font-bold tabular-nums">{value.toLocaleString('en-IN')}</span>
              <span className="mt-1 text-[12.5px] text-text-muted">{label}</span>
            </div>
          ))}
        </section>
      ) : loading ? (
        <div className="grid grid-cols-3 gap-2.5 animate-pulse" aria-hidden>{[1, 2, 3].map((i) => <div key={i} className="card h-[96px]" />)}</div>
      ) : null}

      <Panel labelledBy="rail-trending" title="Trending this week" icon={<TrendingUp className="w-[18px] h-[18px] text-civic-400" aria-hidden />}
        footer={<Link href="/explore?sort=trending" className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-civic-400 hover:text-civic-300">See all trending <ArrowRight className="w-4 h-4" aria-hidden /></Link>}>
        {loading ? (
          <div className="p-4 space-y-3 animate-pulse" aria-hidden>{[1, 2, 3].map((i) => <div key={i} className="h-[52px] bg-base-700 rounded-md" />)}</div>
        ) : trending!.length === 0 ? (
          <p className="px-4 py-3 text-[13px] text-text-muted">Nothing is trending this week. Support or discuss a report to move it up.</p>
        ) : (
          <ol className="px-2 py-2">
            {trending!.map((t, i) => (
              <li key={t.id}>
                <Link href={`/issues/${t.id}`} className="flex items-start gap-3 px-2 py-2.5 rounded-md hover:bg-base-750 group">
                  <RankBadge n={i + 1} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium leading-snug line-clamp-2 group-hover:text-civic-400">{t.title}</span>
                    <span className="block text-[12px] text-text-muted mt-1 truncate">{placeLabel(t)} • {t.support_count} {t.support_count === 1 ? 'supporter' : 'supporters'}</span>
                  </span>
                  <PreviewThumb blur={t.cover_blur} category={bySlug(t.category_slug)} count={t.image_count} className="w-14 h-[52px]" />
                </Link>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      {resolved && resolved.length > 0 && (
        <Panel labelledBy="rail-fixed" title="Recently fixed" icon={<CircleCheck className="w-[18px] h-[18px] text-emerald-600 dark:text-emerald-400" aria-hidden />}>
          <ol className="px-2 py-2">
            {resolved.map((r, i) => (
              <li key={r.id}>
                <Link href={`/issues/${r.id}`} className="flex items-start gap-3 px-2 py-2.5 rounded-md hover:bg-base-750 group">
                  <RankBadge n={i + 1} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium leading-snug line-clamp-2 group-hover:text-civic-400">{r.title}</span>
                    <span className="block text-[12px] text-text-muted mt-1 truncate">{placeLabel(r)} • fixed {timeAgo(r.resolved_at)}</span>
                  </span>
                  <PreviewThumb blur={r.cover_blur} category={bySlug(r.category_slug)} className="w-14 h-[52px]" />
                </Link>
              </li>
            ))}
          </ol>
        </Panel>
      )}

      <Panel labelledBy="rail-categories" title="Last 30 days by category" icon={<BarChart3 className="w-[18px] h-[18px] text-civic-400" aria-hidden />}>
        {!counts || counts.length === 0 ? (
          <p className="px-4 py-3 text-[13px] text-text-muted">No reports in the last 30 days.</p>
        ) : (
          <ul className="px-4 pt-3 pb-4 space-y-3">
            {counts.slice(0, 6).map((c) => {
              const cat = bySlug(c.category_slug);
              const pct = total ? Math.round((Number(c.total) / total) * 100) : 0;
              return (
                <li key={c.category_slug}>
                  <Link href={`/explore?category=${c.category_slug}`} className="block group">
                    <span className="flex items-center gap-2 text-[13px] mb-1.5">
                      <span className="cat-ink flex" style={{ '--cat': cat?.color ?? '#0F6B65' } as React.CSSProperties}><CategoryIcon icon={cat?.icon} className="w-4 h-4" /></span>
                      <span className="text-text-secondary group-hover:text-text-primary truncate">{cat?.name ?? c.category_slug}</span>
                      <span className="ml-auto text-[12px] text-text-muted tabular-nums">{c.total}{Number(c.resolved_count) > 0 ? `, ${c.resolved_count} fixed` : ''}</span>
                    </span>
                    <span className="block h-1.5 bg-base-700 rounded-full overflow-hidden" aria-hidden>
                      <span className="block h-full rounded-full" style={{ width: `${Math.max(pct, 2)}%`, background: cat?.color ?? '#0F6B65' }} />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <nav className="px-1 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-text-muted" aria-label="About CivicSense">
        <Link href="/about" className="hover:text-text-primary">How CivicSense works</Link>
        <Link href="/authorities" className="hover:text-text-primary">Authorities</Link>
        <Link href="/privacy" className="hover:text-text-primary">Privacy</Link>
      </nav>
    </>
  );
}
