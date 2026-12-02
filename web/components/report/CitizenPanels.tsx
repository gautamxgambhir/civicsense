'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { CheckCircle2, ExternalLink, MessageSquareReply, Megaphone, RadioTower, Sparkles, ThumbsDown } from 'lucide-react';
import { getSupabase } from '@/lib/supabase/browser';
import { errorMessage } from '@/lib/format';
import { Field, Spinner } from '@/components/ui/primitives';
import { ImageUploader, type UploadedImage } from './ImageUploader';
import { STATUS_META, canTransition } from '@/lib/domain/status';
import type { ResolutionCheck } from '@/lib/ai/schemas';
import type { Report, ReportStatus, ReportUpdate } from '@/lib/types';

export function InfoRequestPanel({ report, request, onChanged }: { report: Report; request: ReportUpdate | undefined; onChanged: () => void }) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    const { error } = await getSupabase().rpc('respond_to_info_request', { p_report_id: report.id, p_body: body.trim() });
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    toast.success('Sent to the authority');
    setBody('');
    onChanged();
  }
  return (
    <section className="bg-orange-500/5 border border-orange-500/30 rounded-md p-4 space-y-2">
      <h2 className="text-[15px] font-semibold text-orange-700 dark:text-orange-200 flex items-center gap-2"><MessageSquareReply className="w-4 h-4" aria-hidden /> The authority needs more information</h2>
      {request && <p className="text-sm text-text-secondary whitespace-pre-line">“{request.body}”</p>}
      <textarea className="textarea" rows={3} maxLength={3000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Your answer (you can also edit the report text above)" />
      <button className="btn-primary-sm" disabled={busy || body.trim().length < 5} onClick={send}>{busy && <Spinner />} Send response</button>
    </section>
  );
}

export function VerifyPanel({ report, isOwner, myVerdict, signedIn, onChanged, canCompare }: {
  report: Report; isOwner: boolean; myVerdict: 'confirmed' | 'disputed' | null; signedIn: boolean; onChanged: () => void;
  /** true when both original evidence and resolution photos exist */ canCompare: boolean;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState<ResolutionCheck | null>(null);
  const [checking, setChecking] = useState(false);

  async function verdict(v: 'confirmed' | 'disputed') {
    if (v === 'disputed' && note.trim().length < 5) {
      toast.error('Say briefly what is still wrong.');
      return;
    }
    setBusy(true);
    const { error } = await getSupabase().rpc('verify_resolution', { p_report_id: report.id, p_verdict: v, p_note: note.trim() || null });
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    toast.success(v === 'confirmed' ? 'Thanks for confirming the fix' : 'Dispute recorded. The authority has been notified.');
    setNote('');
    onChanged();
  }

  async function runCheck() {
    setChecking(true);
    try {
      const res = await fetch(`/api/reports/${report.id}/resolution-check`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setCheck(json.analysis);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setChecking(false);
    }
  }

  return (
    <section className="bg-green-500/5 border border-green-500/25 rounded-md p-4 space-y-3">
      <h2 className="text-[15px] font-semibold text-green-700 dark:text-green-200 flex items-center gap-2"><CheckCircle2 className="w-4 h-4" aria-hidden /> {report.status === 'verified' ? 'Fix verified' : 'Is it actually fixed?'}</h2>
      <p className="text-xs text-text-secondary">
        {report.verify_confirm_count} confirmed · {report.verify_dispute_count} disputed by citizens.
        {isOwner && report.status === 'resolved' ? ' As the reporter, your answer decides whether this is closed as verified or reopened.' : ''}
      </p>
      {signedIn ? (
        <>
          {myVerdict && <p className="text-xs text-text-muted">You said: <span className="text-text-primary">{myVerdict === 'confirmed' ? 'fixed' : 'not fixed'}</span>. You can change it.</p>}
          <textarea className="textarea" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note (required if it is not fixed)" />
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary-sm" disabled={busy} onClick={() => verdict('confirmed')}><CheckCircle2 className="w-3.5 h-3.5" /> Yes, it’s fixed</button>
            <button className="btn-outline-sm" disabled={busy} onClick={() => verdict('disputed')}><ThumbsDown className="w-3.5 h-3.5" /> Not fixed</button>
            {canCompare && <button className="btn-ghost-sm ml-auto" disabled={checking} onClick={runCheck}>{checking ? <Spinner /> : <Sparkles className="w-3.5 h-3.5" />} Compare photos with AI</button>}
          </div>
        </>
      ) : (
        <p className="text-xs text-text-muted">Sign in to confirm or dispute the fix.</p>
      )}
      {check && (
        <div className="text-xs bg-base-900/50 border border-border-default rounded p-3 space-y-1.5">
          <p className="font-medium flex items-center gap-1.5"><Sparkles className="w-3.5 h-3.5 text-civic-400" aria-hidden /> Advisory photo comparison (AI):{' '}
            {check.appears_resolved === null ? 'photos are not conclusive' : check.appears_resolved ? 'looks resolved' : 'does not look resolved'} ({Math.round(check.confidence * 100)}%)</p>
          {check.after_observations.length > 0 && <p className="text-text-muted">After: {check.after_observations.join('; ')}</p>}
          {check.same_location_likely === false && <p className="text-amber-700 dark:text-amber-300">The photos may not show the same location.</p>}
          {check.concerns.map((c, i) => <p key={i} className="text-amber-700 dark:text-amber-300">• {c}</p>)}
          <p className="text-text-muted">This does not change the report status.</p>
        </div>
      )}
    </section>
  );
}

/**
 * The reporter records what the official channel told them. Stored as a citizen
 * action and labelled "reported by the reporter" everywhere it appears.
 */
export function ReporterUpdatePanel({ report, userId, onChanged }: { report: Report; userId: string; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<ReportStatus | ''>('');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<UploadedImage[]>([]);
  const [busy, setBusy] = useState(false);
  const options = (['acknowledged', 'in_progress', 'resolved'] as ReportStatus[]).filter((s) => canTransition(report.status, s));
  const uploading = photos.some((p) => p.status === 'processing' || p.status === 'uploading');
  if (options.length === 0) return null;

  async function save() {
    if (!status) return;
    setBusy(true);
    const { error } = await getSupabase().rpc('reporter_status_update', {
      p_report_id: report.id, p_status: status, p_note: note.trim(),
      p_resolution_paths: status === 'resolved' ? photos.filter((p) => p.path).map((p) => p.path) : null,
    });
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    toast.success('Update recorded on the timeline');
    setOpen(false); setStatus(''); setNote(''); setPhotos([]);
    onChanged();
  }

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center gap-3">
        <RadioTower className="w-4 h-4 text-text-muted flex-shrink-0" aria-hidden />
        <div className="flex-1 min-w-[200px]">
          <h2 className="text-[15px] font-semibold">Heard back from the authority?</h2>
          <p className="text-xs text-text-muted">Record what the official channel told you. It appears on the timeline as reported by you.</p>
        </div>
        {!open && <button className="btn-outline-sm" onClick={() => setOpen(true)}>Add update</button>}
      </div>
      {open && (
        <div className="mt-4 space-y-3">
          <Field group label="What did they say?">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Status from authority">
              {options.map((o) => (
                <button key={o} type="button" role="radio" aria-checked={status === o} onClick={() => setStatus(o)}
                  className={status === o ? 'btn-sm bg-civic-400 text-accent-fg' : 'btn-outline-sm'}>{STATUS_META[o].label}</button>
              ))}
            </div>
          </Field>
          <Field label="Details">
            <textarea className="textarea" rows={2} maxLength={1500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Helpline said the ward engineer has been assigned" />
          </Field>
          {status === 'resolved' && (
            <Field group label="Photos of the fix (optional)">
              <ImageUploader userId={userId} prefix={`resolution/${report.id}`} images={photos} onChange={setPhotos} max={4} />
            </Field>
          )}
          <div className="flex gap-2">
            <button className="btn-primary-sm" disabled={busy || uploading || !status || note.trim().length < 5} onClick={save}>{busy && <Spinner />} Save update</button>
            <button className="btn-ghost-sm" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Shown to the reporter once a report is past its expected resolution date. */
export function EscalationPanel({ report, hasEscalation, onChanged }: { report: Report; hasEscalation: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  if (hasEscalation) return null;
  async function escalate() {
    setBusy(true);
    try {
      const res = await fetch(`/api/reports/${report.id}/escalate`, { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? 'Could not prepare the escalation.');
      toast.success('Escalation ready. File it on the national grievance portal.');
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-lg border border-orange-500/30 bg-orange-500/5 p-4 flex flex-wrap items-center gap-3">
      <Megaphone className="w-4 h-4 text-orange-700 dark:text-orange-300 flex-shrink-0" aria-hidden />
      <div className="flex-1 min-w-[220px]">
        <h2 className="text-[15px] font-semibold text-orange-800 dark:text-orange-200">This report is past its expected resolution date</h2>
        <p className="text-xs text-text-secondary">CivicSense can prepare an escalation for CPGRAMS, the national grievance portal, citing your original complaint.</p>
      </div>
      <button className="btn-outline-sm" disabled={busy} onClick={escalate}>{busy ? <Spinner /> : <ExternalLink className="w-3.5 h-3.5" />} Prepare escalation</button>
    </section>
  );
}
