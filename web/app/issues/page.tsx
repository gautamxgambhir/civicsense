import { redirect } from 'next/navigation';

/** /issues is the old listing URL: keep links working by sending them to Explore with filters intact. */
export default function IssuesIndex({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const qs = new URLSearchParams(Object.entries(searchParams).filter(([, v]) => v) as [string, string][]);
  redirect(`/explore${qs.toString() ? `?${qs}` : ''}`);
}
