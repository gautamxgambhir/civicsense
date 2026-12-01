import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { ReportDetailView } from '@/components/report/ReportDetailView';
import { createUserClient } from '@/lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  if (!UUID.test(params.id)) return { title: 'Report not found' };
  try {
    const { data } = await createUserClient().from('reports').select('title, description, city, public_code').eq('id', params.id).maybeSingle();
    if (!data) return { title: 'Report' };
    return {
      title: `${data.title}${data.city ? ` · ${data.city}` : ''}`,
      description: data.description.slice(0, 160),
      openGraph: { title: data.title, description: data.description.slice(0, 160) },
    };
  } catch {
    return { title: 'Report' };
  }
}

export default function ReportPage({ params }: { params: { id: string } }) {
  if (!UUID.test(params.id)) notFound();
  return (
    <CommunityLayout wide>
      <div className="max-w-5xl">
        <Suspense>
          <ReportDetailView id={params.id} />
        </Suspense>
      </div>
    </CommunityLayout>
  );
}
