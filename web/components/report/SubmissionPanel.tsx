'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { BadgeCheck, Building2, Copy, ExternalLink, Info, Phone, ShieldAlert } from 'lucide-react';
import { getSupabase } from '@/lib/supabase/browser';
import { METHOD_LABEL, SUBMISSION_META } from '@/lib/domain/submission';
import { errorMessage, formatDateTime } from '@/lib/format';
import { Spinner, SubmissionBadge } from '@/components/ui/primitives';
import type { Authority, AuthorityDepartment, AuthoritySubmission } from '@/lib/types';

/**
 * Where the report stands with the authority. Distinguishes direct submissions
 * from hand-offs to official channels, and user-recorded references (unverified)
 * from confirmed ones. Never claims more than is known.
 */
export function SubmissionPanel({ submissions, authority, department, isOwner, routingExplanation, onChanged }: {
  submissions: AuthoritySubmission[];
  authority: Authority | null;
  department: AuthorityDepartment | null;
  isOwner: boolean;
  routingExplanation: string | null;
  onChanged: () => void;
}) {
  const primary = submissions.filter((s) => !s.authority_id || s.authority_id === authority?.id);
  const escalations = submissions.filter((s) => s.authority_id && s.authority_id !== authority?.id);

  return (
    <section className="card p-4 space-y-4" aria-label="Authority hand-off">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-md bg-base-700 flex items-center justify-center flex-shrink-0"><Building2 className="w-4 h-4 text-text-muted" aria-hidden /></span>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold leading-snug">{authority?.name ?? 'No registered authority'}</div>
          {department && <div className="text-xs text-text-muted">{department.name}</div>}
          {routingExplanation && <p className="text-xs text-text-muted mt-1">{routingExplanation}</p>}
        </div>
      </div>
      {primary.length === 0 && <p className="text-xs text-text-muted">Routing to an authority is pending.</p>}
      {primary.slice(0, 1).map((s) => <SubmissionBlock key={s.id} submission={s} authority={authority} isOwner={isOwner} onChanged={onChanged} />)}
      {escalations.map((s) => (
        <div key={s.id} className="border-t border-border-subtle pt-4">
          <div className="text-xs font-medium text-text-secondary mb-2">Escalation</div>
          <SubmissionBlock submission={s} authority={null} isOwner={isOwner} onChanged={onChanged} />
        </div>
      ))}
    </section>
  );
}

function SubmissionBlock({ submission, authority, isOwner, onChanged }: { submission: AuthoritySubmission; authority: Authority | null; isOwner: boolean; onChanged: () => void }) {
  const [ref, setRef] = useState('');
  const [refUrl, setRefUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [showComplaint, setShowComplaint] = useState(false);
  const meta = SUBMISSION_META[submission.state];
  const channelUrl = submission.official_url ?? authority?.website_url ?? null;
  const isPhone = channelUrl?.startsWith('tel:');
  const needsUserAction = ['awaiting_user_submission', 'redirected', 'failed'].includes(submission.state);

  async function rpc(action: 'opened' | 'reference') {
    setBusy(true);
    const { error } = await getSupabase().rpc('record_external_submission', {
      p_submission_id: submission.id, p_action: action,
      p_reference: action === 'reference' ? ref.trim() : null,
      p_reference_url: action === 'reference' && refUrl.trim() ? refUrl.trim() : null,
    });
    setBusy(false);
    if (error) {
      toast.error(errorMessage(error));
      return;
    }
    if (action === 'reference') {
      toast.success('Reference number saved');
      setRef('');
      setRefUrl('');
    }
    onChanged();
  }

  async function copyComplaint() {
    if (!submission.complaint_text) return;
    try {
      await navigator.clipboard.writeText(submission.complaint_text);
      toast.success('Complaint copied — paste it on the official channel');
    } catch {
      setShowComplaint(true);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SubmissionBadge state={submission.state} />
        {submission.method && <span className="text-xs text-text-muted">via {METHOD_LABEL[submission.method]}</span>}
      </div>
      <p className="text-xs text-text-secondary leading-relaxed">{meta.explain}</p>

      {submission.external_reference && (
        <div className="text-xs rounded-md border border-border-default bg-base-850 p-3 space-y-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {meta.confirmed ? <BadgeCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden /> : <ShieldAlert className="w-3.5 h-3.5 text-sky-700 dark:text-sky-300" aria-hidden />}
            <span className="text-text-muted">{meta.confirmed ? 'Authority reference' : 'Reference recorded by the reporter (not verified by the authority)'}</span>
          </div>
          <div className="font-mono text-sm text-text-primary">{submission.external_reference}</div>
          {submission.external_url && <a href={submission.external_url} target="_blank" rel="noopener noreferrer nofollow" className="text-civic-400 hover:text-civic-300 inline-flex items-center gap-1">Track on the official site <ExternalLink className="w-3 h-3" /></a>}
          {submission.confirmed_at && <div className="text-text-muted">Confirmed {formatDateTime(submission.confirmed_at)}</div>}
          {submission.external_status && <div className="text-text-muted">Authority status: {submission.external_status}</div>}
        </div>
      )}
      {submission.error && <p className="text-xs text-red-700 dark:text-red-300">{submission.error}</p>}

      {isOwner && needsUserAction && (
        <div className="space-y-3 border-t border-border-subtle pt-3">
          <ol className="text-xs text-text-secondary space-y-1 list-decimal pl-4">
            <li>Copy the prepared complaint.</li>
            <li>File it on the official {isPhone ? 'helpline' : 'channel'} (you may need to sign in there with your own details).</li>
            <li>Enter the complaint number they give you below.</li>
          </ol>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-outline-sm" onClick={copyComplaint}><Copy className="w-3.5 h-3.5" /> Copy complaint</button>
            <button type="button" className="btn-ghost-sm" aria-expanded={showComplaint} onClick={() => setShowComplaint((v) => !v)}>{showComplaint ? 'Hide' : 'Preview'}</button>
            {channelUrl && (
              <a href={channelUrl} target={isPhone ? undefined : '_blank'} rel="noopener noreferrer" onClick={() => rpc('opened')} className="btn-primary-sm">
                {isPhone ? <><Phone className="w-3.5 h-3.5" /> Call {channelUrl.replace('tel:', '')}</> : <><ExternalLink className="w-3.5 h-3.5" /> Open official channel</>}
              </a>
            )}
            {authority?.helpline && !isPhone && (
              <a href={`tel:${authority.helpline}`} className="btn-ghost-sm"><Phone className="w-3.5 h-3.5" /> {authority.helpline}</a>
            )}
          </div>
          {showComplaint && submission.complaint_text && (
            <pre className="text-[11px] whitespace-pre-wrap bg-base-850 border border-border-default rounded-md p-3 text-text-secondary max-h-64 overflow-y-auto">{submission.complaint_text}</pre>
          )}
          <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (ref.trim().length >= 3) rpc('reference'); }}>
            <input className="input" placeholder="Complaint / reference number" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={80} aria-label="Complaint or reference number" />
            <input className="input" placeholder="Tracking link (optional, https://)" value={refUrl} onChange={(e) => setRefUrl(e.target.value)} aria-label="Tracking link" />
            <button className="btn-primary-sm justify-self-start" disabled={busy || ref.trim().length < 3}>{busy && <Spinner />} Save reference</button>
          </form>
          {authority && !authority.contact_verified_at && (
            <p className="text-[11px] text-text-muted flex gap-1.5"><Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" aria-hidden />CivicSense has not yet verified this authority’s contact details. If the link or number has changed, use the authority’s official website.</p>
          )}
        </div>
      )}
    </div>
  );
}
