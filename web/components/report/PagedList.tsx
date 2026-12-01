'use client';

import { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/primitives';
import { errorMessage } from '@/lib/format';
import { ReportRow, type ReportRowData } from './ReportRow';

/** Offset-paginated list of report rows with loading / empty / error states. */
export function PagedList({ fetchPage, empty, deps = [] }: {
  fetchPage: (offset: number, limit: number) => Promise<ReportRowData[]>;
  empty: React.ReactNode;
  deps?: unknown[];
}) {
  const PAGE = 20;
  const [rows, setRows] = useState<ReportRowData[] | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (offset: number) => {
    setBusy(true);
    setError(null);
    try {
      const page = await fetchPage(offset, PAGE);
      setRows((prev) => (offset === 0 ? page : [...(prev ?? []), ...page]));
      setDone(page.length < PAGE);
    } catch (err) {
      setError(errorMessage(err, 'Could not load this list.'));
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    setRows(null);
    load(0);
  }, [load]);

  if (error && !rows) return <ErrorState message={error} onRetry={() => load(0)} />;
  if (!rows) return <div className="flex items-center gap-2 text-sm text-text-muted py-6"><Spinner /> Loading…</div>;
  if (rows.length === 0) return <>{typeof empty === 'string' ? <EmptyState title={empty} /> : empty}</>;
  return (
    <div className="card overflow-hidden">
      <ul className="divide-y divide-border-subtle">{rows.map((r) => <ReportRow key={r.id} r={r} />)}</ul>
      {!done && (
        <div className="p-3 text-center border-t border-border-subtle">
          <button className="btn-ghost-sm" disabled={busy} onClick={() => load(rows.length)}>{busy ? <Spinner /> : 'Load more'}</button>
        </div>
      )}
      {error && <div className="p-3"><ErrorState message={error} onRetry={() => load(rows.length)} /></div>}
    </div>
  );
}
