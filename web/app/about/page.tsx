import type { Metadata } from 'next';
import Link from 'next/link';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { SUBMISSION_META } from '@/lib/domain/submission';
import { STATUS_META } from '@/lib/domain/status';
import type { ReportStatus, SubmissionState } from '@/lib/types';

export const metadata: Metadata = { title: 'How CivicSense works' };

const STEPS = [
  ['Report', 'Add photos, pin the exact location and describe the problem. Photos are stripped of hidden location data on your device before upload.'],
  ['Structure', 'An AI assistant suggests a category, severity and a clear title, flags missing details such as a landmark, and checks for similar reports nearby. You accept or ignore each suggestion; nothing is invented on your behalf.'],
  ['Route', 'CivicSense matches the location and category against its registry of civic bodies (municipal corporations, water boards, traffic police and national bodies) and picks the responsible department.'],
  ['Hand off', 'Where an authority offers a direct integration, CivicSense submits through it. Where it does not (most Indian bodies today), CivicSense prepares the complaint and links the official channel; you file it and record the reference number.'],
  ['Track', 'The reporter records the reference number and any update the official channel gives them (labelled as reported by the citizen). Direct integrations sync status automatically. Overdue reports can be escalated to CPGRAMS. Everyone following the report is notified.'],
  ['Verify', 'When marked resolved, the reporter confirms or disputes the fix. Disputes reopen the report.'],
] as const;

export default function AboutPage() {
  const states: SubmissionState[] = ['awaiting_user_submission', 'redirected', 'manual_verification_required', 'confirmed', 'submitted_api', 'reference_received', 'status_synced', 'failed', 'not_routable'];
  const statuses: ReportStatus[] = ['submitted', 'acknowledged', 'in_review', 'assigned', 'in_progress', 'needs_info', 'resolved', 'verified', 'rejected', 'duplicate', 'closed'];
  return (
    <CommunityLayout>
      <article className="space-y-6 text-sm text-text-secondary leading-relaxed">
        <header>
          <h1 className="text-[26px] leading-tight tracking-tight font-bold text-text-primary">How CivicSense works</h1>
          <p className="mt-1">A public record of civic problems, and of what happens to them.</p>
        </header>
        <ol className="space-y-3">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="flex gap-3"><span className="font-mono text-xs text-civic-400 mt-0.5 w-5">{i + 1}.</span><span><span className="font-semibold text-text-primary">{t}.</span> {d}</span></li>
          ))}
        </ol>
        <section>
          <h2 className="text-[16px] font-semibold text-text-primary mb-2">What the authority labels mean</h2>
          <p className="mb-3">CivicSense never says a report reached an authority unless an integration or the authority itself confirmed it.</p>
          <dl className="space-y-2">
            {states.map((s) => (
              <div key={s} className="grid sm:grid-cols-[220px_1fr] gap-1">
                <dt className="font-medium text-text-primary">{SUBMISSION_META[s].label}</dt><dd className="text-xs">{SUBMISSION_META[s].explain}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h2 className="text-[16px] font-semibold text-text-primary mb-2">Report statuses</h2>
          <dl className="space-y-2">
            {statuses.map((s) => (
              <div key={s} className="grid sm:grid-cols-[220px_1fr] gap-1"><dt className="font-medium text-text-primary">{STATUS_META[s].label}</dt><dd className="text-xs">{STATUS_META[s].explain}</dd></div>
            ))}
          </dl>
        </section>
        <p>See the <Link href="/authorities" className="text-civic-400">authority registry</Link> and our <Link href="/privacy" className="text-civic-400">privacy notes</Link>.</p>
      </article>
    </CommunityLayout>
  );
}
