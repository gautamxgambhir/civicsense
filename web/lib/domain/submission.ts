import type { SubmissionMethod, SubmissionState } from '@/lib/types';

/**
 * How CivicSense communicates the authority hand-off. The wording here is the
 * credibility contract: never imply an authority received a report unless an
 * integration confirmed it or authority staff did.
 */
export interface SubmissionMeta {
  label: string;
  explain: string;
  tone: 'neutral' | 'action' | 'pending' | 'success' | 'warning' | 'danger';
  /** true only when an authority-side confirmation exists */
  confirmed: boolean;
}

export const SUBMISSION_META: Record<SubmissionState, SubmissionMeta> = {
  not_routable: {
    label: 'No registered authority',
    explain: 'CivicSense has no registered civic body for this location yet. The report is public on CivicSense; use the national grievance portal or your local body.',
    tone: 'warning', confirmed: false,
  },
  awaiting_user_submission: {
    label: 'Awaiting your submission',
    explain: 'This authority has no direct integration. CivicSense prepared the complaint. File it on the official channel, then add the reference number here.',
    tone: 'action', confirmed: false,
  },
  redirected: {
    label: 'Redirected to official channel',
    explain: 'The reporter opened the official channel. CivicSense has not received a reference number yet.',
    tone: 'pending', confirmed: false,
  },
  pending: {
    label: 'Submission pending',
    explain: 'Queued for direct submission through the authority integration.',
    tone: 'pending', confirmed: false,
  },
  submitted_api: {
    label: 'Submitted directly',
    explain: 'Submitted through the authority’s integration, which acknowledged receipt.',
    tone: 'success', confirmed: true,
  },
  reference_received: {
    label: 'Authority reference received',
    explain: 'The authority’s integration returned an official reference number.',
    tone: 'success', confirmed: true,
  },
  confirmed: {
    label: 'Submission confirmed',
    explain: 'Authority staff confirmed this complaint exists in their system.',
    tone: 'success', confirmed: true,
  },
  status_synced: {
    label: 'Status synced',
    explain: 'Status updates are synced from the authority’s system.',
    tone: 'success', confirmed: true,
  },
  manual_verification_required: {
    label: 'Reference awaiting verification',
    explain: 'The reporter recorded a reference number from the official channel. It has not been verified by the authority yet.',
    tone: 'pending', confirmed: false,
  },
  failed: {
    label: 'Direct submission failed',
    explain: 'The authority integration rejected or did not answer. File on the official channel instead.',
    tone: 'danger', confirmed: false,
  },
};

export const SUBMISSION_TONE_CLASS: Record<SubmissionMeta['tone'], string> = {
  neutral: 'text-text-secondary bg-base-700 border-border-default',
  action: 'text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30',
  pending: 'text-sky-700 dark:text-sky-300 bg-sky-500/10 border-sky-500/30',
  success: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
  warning: 'text-orange-700 dark:text-orange-300 bg-orange-500/10 border-orange-500/30',
  danger: 'text-red-700 dark:text-red-300 bg-red-500/10 border-red-500/30',
};

export const METHOD_LABEL: Record<SubmissionMethod, string> = {
  api: 'Direct API',
  open311: 'Open311 API',
  web_portal: 'Official website',
  mobile_app: 'Official app',
  email: 'Email',
  phone: 'Helpline',
  in_person: 'In person',
};

/** Methods where CivicSense itself transmits the complaint. */
export const DIRECT_METHODS: SubmissionMethod[] = ['api', 'open311'];
