'use client';

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  ArrowLeft, ArrowUp, Bell, BellOff, Bookmark, Clock, Copy, Flag, MapPin, Navigation, Pencil, Share2, Trash2, Wrench,
} from 'lucide-react';
import { fetchMyInteractions, fetchReportDetail, isMyReport, type ReportDetail } from '@/lib/data/client';
import { getSupabase } from '@/lib/supabase/browser';
import { cn, errorMessage, formatDateTime, landmarkLabel, placeLabel, timeAgo } from '@/lib/format';
import { URGENCY_LABEL } from '@/lib/domain/severity';
import { useAuth } from '@/components/providers/AuthProvider';
import { useCategories } from '@/components/providers/CategoriesProvider';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { Avatar, ErrorState, Modal, SeverityTag, Spinner, StatusBadge } from '@/components/ui/primitives';
import { EvidenceImage } from './EvidenceImage';
import { AiLabel, StatusRail, StatusTimeline } from './StatusTimeline';
import { SubmissionPanel } from './SubmissionPanel';
import { Comments } from './Comments';
import { EscalationPanel, InfoRequestPanel, ReporterUpdatePanel, VerifyPanel } from './CitizenPanels';
import { FlagDialog } from './FlagDialog';
import { useInteraction } from './useInteraction';
import { shareReport } from './FeedCard';

const StaticMap = dynamic(() => import('@/components/location/StaticMap'), { ssr: false, loading: () => <div className="h-[200px] rounded-md bg-base-800 animate-pulse" /> });

export function ReportDetailView({ id }: { id: string }) {
  const { user, loading: authLoading } = useAuth();
  const [detail, setDetail] = useState<ReportDetail | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState(false);
  const [inter, setInter] = useState<Awaited<ReturnType<typeof fetchMyInteractions>> | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const d = await fetchReportDetail(id);
      setDetail(d);
      if (d && user) {
        const [owner, i] = await Promise.all([isMyReport(id), fetchMyInteractions(id, user.id)]);
        setMine(owner);
        setInter(i);
      } else {
        setMine(false);
        setInter(null);
      }
    } catch (err) {
      setError(errorMessage(err, 'Could not load this report.'));
    }
  }, [id, user]);

  useEffect(() => {
    if (!authLoading) load();
  }, [load, authLoading]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (detail === undefined) return <DetailSkeleton />;
  if (detail === null) {
    return (
      <div className="py-16 text-center">
        <h1 className="text-[24px] font-bold tracking-tight">Report not found</h1>
        <p className="text-sm text-text-muted mt-2">It may have been withdrawn, is under moderator review, or the link is wrong.</p>
        <Link href="/" className="btn-primary-sm mt-5 inline-flex">Back to the feed</Link>
      </div>
    );
  }
  return <DetailBody key={`${detail.report.id}:${detail.report.updated_at}:${inter ? 1 : 0}`} detail={detail} mine={mine} inter={inter} reload={load} />;
}

function DetailBody({ detail, mine, inter, reload }: {
  detail: ReportDetail; mine: boolean; inter: Awaited<ReturnType<typeof fetchMyInteractions>> | null; reload: () => void;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const { bySlug, subcategories } = useCategories();
  const r = detail.report;
  const category = bySlug(r.category_slug);
  const sub = subcategories.find((s) => s.slug === r.subcategory_slug);
  const support = useInteraction('report_supports', r.id, inter?.supported ?? false, r.support_count);
  const follow = useInteraction('report_follows', r.id, inter?.following ?? false);
  const save = useInteraction('saved_reports', r.id, inter?.saved ?? false);
  const [flagOpen, setFlagOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const evidence = detail.images.filter((i) => i.kind === 'evidence');
  const resolution = detail.images.filter((i) => i.kind === 'resolution');
  const infoRequest = [...detail.updates].reverse().find((u) => u.kind === 'info_request');
  const isNew = params.get('new') === '1';

  async function withdraw() {
    if (!confirm('Withdraw this report? This permanently deletes the report, its comments and its timeline. This cannot be undone.')) return;
    const res = await fetch(`/api/reports/${r.id}`, { method: 'DELETE' });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(json.error ?? 'Could not withdraw the report.');
    toast.success('Report withdrawn');
    router.push('/my-reports');
  }

  return (
    <div className="space-y-4">
      {/* Back returns to wherever the reader came from on CivicSense (a filtered list, the map); otherwise the feed */}
      <Link href="/" onClick={(e) => {
        if (document.referrer && new URL(document.referrer).origin === window.location.origin && window.history.length > 1) { e.preventDefault(); router.back(); }
      }} className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-text-muted hover:text-text-primary"><ArrowLeft className="w-4 h-4" /> Back</Link>

      {isNew && mine && (
        <div className="rounded-md border border-civic-400/30 bg-civic-400/5 p-3 text-sm">
          <span className="font-semibold text-civic-300">Report {r.public_code} submitted.</span>{' '}
          {r.moderation_state !== 'visible' ? 'It is waiting for a quick moderator review before appearing publicly.' : 'It is now public.'}{' '}
          {detail.submissions[0] && ['awaiting_user_submission', 'redirected'].includes(detail.submissions[0].state) && 'Next: file it with the authority using the steps below.'}
        </div>
      )}
      {r.moderation_state !== 'visible' && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-200">{r.moderation_reason ?? 'This report is hidden from the public feed pending moderator review.'}</div>
      )}

      <article className="card overflow-hidden">
        <div className="p-5 sm:p-6 space-y-3.5">
          <div className="flex flex-wrap items-center gap-2 text-[13.5px] text-text-muted">
            <span className="inline-flex items-center gap-1.5 text-text-secondary"><CategoryIcon icon={category?.icon} color={category?.color} /> {category?.name ?? r.category_slug}{sub ? ` · ${sub.name}` : ''}</span>
            <span>·</span>
            <SeverityTag severity={r.severity} />
            {r.urgency !== 'routine' && <><span>·</span><span className="text-orange-700 dark:text-orange-300">{URGENCY_LABEL[r.urgency]}</span></>}
            <span className="ml-auto text-[13px] font-semibold text-text-muted tabular-nums" title="Report number">{r.public_code}</span>
          </div>
          <div className="flex items-start gap-3">
            <h1 className="text-[24px] sm:text-[26px] font-bold leading-tight tracking-tight flex-1">{r.title}</h1>
            <StatusBadge status={r.status} className="mt-1" />
          </div>
          <div className="flex items-center gap-2 text-[13.5px] text-text-muted">
            {detail.reporter ? (
              <Link href={`/profile/${detail.reporter.username}`} className="flex items-center gap-1.5 hover:text-text-primary">
                <Avatar name={detail.reporter.display_name} url={detail.reporter.avatar_url} size={20} /> {detail.reporter.display_name}
              </Link>
            ) : <span>Anonymous citizen{mine ? ' (you)' : ''}</span>}
            <span>·</span>
            <span className="inline-flex items-center gap-1" title={formatDateTime(r.created_at)}><Clock className="w-3 h-3" aria-hidden /> {timeAgo(r.created_at)}</span>
            {r.sla_due_at && !['resolved', 'verified', 'closed', 'rejected', 'duplicate'].includes(r.status) && (
              <><span>·</span><span className={new Date(r.sla_due_at) < new Date() ? 'text-red-700 dark:text-red-300' : ''}>{new Date(r.sla_due_at) < new Date() ? 'Past expected resolution time' : `Expected by ${new Date(r.sla_due_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}</span></>
            )}
          </div>
          <p className="text-[14.5px] text-text-secondary leading-relaxed whitespace-pre-line max-w-[72ch]">{r.description}</p>
          {(r.category_source !== 'user' || r.severity_source !== 'user' || r.title_source !== 'user') && (
            <p className="text-[12.5px] text-text-muted">
              Assistant suggestions accepted by the reporter for: {[r.title_source !== 'user' && 'title', r.category_source !== 'user' && 'category', r.severity_source !== 'user' && 'severity'].filter(Boolean).join(', ')}.
            </p>
          )}
        </div>

        {evidence.length > 0 && (
          <div id="evidence" className={cn('scroll-mt-24 px-5 sm:px-6 pb-5 grid gap-2', evidence.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
            {evidence.map((img, i) => (
              <EvidenceImage key={img.id} path={img.storage_path} blurDataUrl={img.blur_data_url} alt={`Evidence photo ${i + 1} for ${r.title}`} aspect={evidence.length > 1 ? 'aspect-[4/3]' : 'aspect-[2/1]'} onExpand={setLightbox} />
            ))}
          </div>
        )}

        <div className="px-3 sm:px-4 py-2.5 border-t border-border-subtle flex flex-wrap items-center gap-1 text-[13.5px]">
          <button onClick={support.toggle} aria-pressed={support.on} disabled={support.busy} className={cn('flex items-center gap-1.5 h-9 px-3.5 rounded-full font-semibold', support.on ? 'text-civic-300 bg-civic-50' : 'text-text-muted hover:text-text-primary hover:bg-base-750')}>
            <ArrowUp className="w-4 h-4" strokeWidth={2.5} /> {support.count} <span className="font-normal">{support.on ? 'Supported' : 'Support'}</span>
          </button>
          <button onClick={follow.toggle} aria-pressed={follow.on} className={cn('flex items-center gap-1.5 h-9 px-3.5 rounded-full font-medium', follow.on ? 'text-civic-400' : 'text-text-muted hover:text-text-primary hover:bg-base-750')}>
            {follow.on ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />} {follow.on ? 'Following' : 'Follow'}
          </button>
          <button onClick={save.toggle} aria-pressed={save.on} className={cn('flex items-center gap-1.5 h-9 px-3.5 rounded-full font-medium', save.on ? 'text-civic-400' : 'text-text-muted hover:text-text-primary hover:bg-base-750')}>
            <Bookmark className={cn('w-4 h-4', save.on && 'fill-current')} /> {save.on ? 'Saved' : 'Save'}
          </button>
          <button onClick={() => shareReport(r.id, r.title)} className="flex items-center gap-1.5 h-9 px-3.5 rounded-full font-medium text-text-muted hover:text-text-primary hover:bg-base-750"><Share2 className="w-4 h-4" /> Share</button>
          <div className="ml-auto flex items-center gap-0.5">
            {mine && ['submitted', 'needs_info'].includes(r.status) && <button onClick={() => setEditOpen(true)} className="flex items-center gap-1.5 h-9 px-3 rounded-full font-medium text-text-muted hover:text-text-primary hover:bg-base-750"><Pencil className="w-3.5 h-3.5" /> Edit</button>}
            {mine && r.status === 'submitted' && <button onClick={withdraw} className="flex items-center gap-1.5 h-9 px-3 rounded-full font-medium text-text-muted hover:text-red-600 dark:hover:text-red-300 hover:bg-base-750"><Trash2 className="w-3.5 h-3.5" /> Withdraw</button>}
            {!mine && user && <button onClick={() => setFlagOpen(true)} className="flex items-center gap-1.5 h-9 px-3 rounded-full font-medium text-text-muted hover:text-text-primary hover:bg-base-750"><Flag className="w-3.5 h-3.5" /> Flag</button>}
          </div>
        </div>
      </article>

      {mine && r.status === 'needs_info' && <InfoRequestPanel report={r} request={infoRequest} onChanged={reload} />}
      {mine && ['submitted', 'acknowledged', 'in_review', 'assigned', 'in_progress', 'needs_info'].includes(r.status) && (
        <ReporterUpdatePanel report={r} userId={user?.id ?? ''} onChanged={reload} />
      )}
      {mine && r.sla_due_at && new Date(r.sla_due_at) < new Date() && ['submitted', 'acknowledged', 'in_review', 'assigned', 'in_progress'].includes(r.status) && (
        <EscalationPanel report={r} hasEscalation={detail.submissions.some((x) => x.authority_id && x.authority_id !== r.authority_id)} onChanged={reload} />
      )}

      <div className="grid md:grid-cols-[1fr_300px] gap-4">
        <div className="space-y-4 min-w-0">
          <section className="card p-5"><StatusRail status={r.status} /></section>

          {(r.status === 'resolved' || r.status === 'verified') && (
            <>
              {resolution.length > 0 && (
                <section className="card p-5">
                  <h2 className="text-[15px] font-semibold flex items-center gap-2 mb-3"><Wrench className="w-4 h-4 text-green-600 dark:text-green-400" aria-hidden /> Proof of resolution</h2>
                  <div className="grid grid-cols-2 gap-2">
                    {resolution.map((img, i) => <EvidenceImage key={img.id} path={img.storage_path} blurDataUrl={img.blur_data_url} alt={`Resolution photo ${i + 1}`} aspect="aspect-[4/3]" onExpand={setLightbox} />)}
                  </div>
                </section>
              )}
              <VerifyPanel report={r} isOwner={mine} myVerdict={inter?.verification ?? null} signedIn={Boolean(user)} onChanged={reload} canCompare={evidence.length > 0 && resolution.length > 0} />
            </>
          )}

          {r.ai_structured && (r.ai_structured.what_happened || r.ai_structured.public_impact) && (
            <section className="card p-5 space-y-2 text-sm">
              <div className="flex items-center justify-between"><h2 className="text-[15px] font-semibold">Structured summary</h2><AiLabel /></div>
              <dl className="grid sm:grid-cols-[150px_1fr] gap-x-4 gap-y-2 text-[13.5px]">
                {r.ai_structured.what_happened && <><dt className="text-text-muted">What happened</dt><dd className="text-text-secondary">{r.ai_structured.what_happened}</dd></>}
                {r.ai_structured.affected_infrastructure && <><dt className="text-text-muted">Infrastructure</dt><dd className="text-text-secondary">{r.ai_structured.affected_infrastructure}</dd></>}
                {r.ai_structured.public_impact && <><dt className="text-text-muted">Public impact</dt><dd className="text-text-secondary">{r.ai_structured.public_impact}</dd></>}
                {r.ai_structured.hazards && r.ai_structured.hazards.length > 0 && <><dt className="text-text-muted">Hazards</dt><dd className="text-text-secondary">{r.ai_structured.hazards.join(', ')}</dd></>}
                {r.ai_structured.image_observations && r.ai_structured.image_observations.length > 0 && <><dt className="text-text-muted">Seen in photos</dt><dd className="text-text-secondary">{r.ai_structured.image_observations.join('; ')}</dd></>}
              </dl>
              <p className="text-[12px] text-text-muted">Derived from the reporter’s text and photos. The reporter’s own words above are the primary record.</p>
            </section>
          )}

          <section className="card p-5">
            <h2 className="text-[15px] font-semibold mb-3">Timeline</h2>
            <StatusTimeline detail={detail} />
          </section>

          {detail.duplicates.length > 0 && (
            <section className="card p-5">
              <h2 className="text-[15px] font-semibold mb-2">Related reports nearby</h2>
              <ul className="space-y-1.5">
                {detail.duplicates.map((d) => d.candidate && (
                  <li key={d.id} className="flex items-center gap-2 text-[13.5px]">
                    <Link href={`/issues/${d.candidate.id}`} className="flex-1 min-w-0 truncate hover:text-civic-300">{d.candidate.title}</Link>
                    <StatusBadge status={d.candidate.status} />
                    <span className="text-text-muted">{d.decision === 'confirmed' ? 'Confirmed duplicate' : `${Math.round(d.similarity * 100)}% similar`}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card p-5">
            <Comments reportId={r.id} />
          </section>
        </div>

        <div className="space-y-4">
          <SubmissionPanel submissions={detail.submissions} authority={detail.authority} department={detail.department} isOwner={mine} routingExplanation={r.routing_explanation} onChanged={reload} />
          <section className="card p-5 space-y-2">
            <h2 className="text-[15px] font-semibold flex items-center gap-2"><MapPin className="w-4 h-4 text-civic-400" aria-hidden /> Location</h2>
            <StaticMap lat={r.latitude} lng={r.longitude} />
            <p className="text-[14px] text-text-secondary">{r.address || placeLabel(r)}</p>
            {r.landmark && <p className="text-[13.5px] text-text-muted">{landmarkLabel(r.landmark)}</p>}
            <p className="text-[12.5px] text-text-muted">{[r.ward, r.city, r.state, r.pincode].filter(Boolean).join(' · ')}</p>
            <div className="flex gap-2 pt-1">
              <a className="btn-outline-sm" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${r.latitude},${r.longitude}`}><Navigation className="w-3.5 h-3.5" /> Directions</a>
              <button className="btn-ghost-sm" onClick={() => navigator.clipboard.writeText(`${r.latitude.toFixed(6)}, ${r.longitude.toFixed(6)}`).then(() => toast.success('Coordinates copied'))}><Copy className="w-3.5 h-3.5" /> Coords</button>
            </div>
          </section>
        </div>
      </div>

      {flagOpen && <FlagDialog open onClose={() => setFlagOpen(false)} targetType="report" targetId={r.id} />}
      {editOpen && <EditDialog detail={detail} onClose={() => setEditOpen(false)} onSaved={reload} />}
      <Modal open={Boolean(lightbox)} onClose={() => setLightbox(null)} title="Photo" wide>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {lightbox && <img src={lightbox} alt="Full size evidence" className="w-full h-auto rounded" />}
      </Modal>
    </div>
  );
}

function EditDialog({ detail, onClose, onSaved }: { detail: ReportDetail; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(detail.report.title);
  const [description, setDescription] = useState(detail.report.description);
  const [landmark, setLandmark] = useState(detail.report.landmark);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const res = await fetch(`/api/reports/${detail.report.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, description, landmark }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(json.error ?? 'Could not save changes');
    toast.success('Report updated');
    onClose();
    onSaved();
  }
  return (
    <Modal open onClose={onClose} title="Edit report">
      <div className="space-y-3">
        <input className="input" value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />
        <textarea className="textarea" rows={6} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Description" />
        <input className="input" value={landmark} maxLength={200} onChange={(e) => setLandmark(e.target.value)} placeholder="Nearest landmark" aria-label="Landmark" />
        <p className="text-[12.5px] text-text-muted">Category, location and photos can’t be changed after submission. Withdraw and re-submit if they are wrong.</p>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost-sm" onClick={onClose}>Cancel</button>
          <button className="btn-primary-sm" onClick={save} disabled={busy}>{busy && <Spinner />} Save</button>
        </div>
      </div>
    </Modal>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true">
      <div className="h-4 w-16 bg-base-800 rounded" />
      <div className="card p-5 space-y-3">
        <div className="h-3 w-48 bg-base-700 rounded" />
        <div className="h-6 w-3/4 bg-base-700 rounded" />
        <div className="h-3 w-full bg-base-700 rounded" />
        <div className="h-3 w-5/6 bg-base-700 rounded" />
        <div className="aspect-[16/9] bg-base-700 rounded" />
      </div>
    </div>
  );
}
