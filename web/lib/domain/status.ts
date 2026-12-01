import type { ReportStatus } from '@/lib/types';

/** Mirrors public.is_valid_status_transition in SQL. */
export const STATUS_TRANSITIONS: Record<ReportStatus, ReportStatus[]> = {
  draft: ['submitted'],
  submitted: ['acknowledged', 'in_review', 'assigned', 'in_progress', 'needs_info', 'resolved', 'rejected', 'duplicate', 'closed'],
  acknowledged: ['in_review', 'assigned', 'in_progress', 'needs_info', 'resolved', 'rejected', 'duplicate', 'closed'],
  in_review: ['acknowledged', 'assigned', 'in_progress', 'needs_info', 'resolved', 'rejected', 'duplicate', 'closed'],
  assigned: ['in_progress', 'needs_info', 'resolved', 'rejected', 'in_review'],
  in_progress: ['assigned', 'needs_info', 'resolved', 'in_review'],
  needs_info: ['in_review', 'in_progress', 'assigned', 'rejected', 'closed'],
  resolved: ['verified', 'in_progress', 'in_review', 'closed'],
  verified: ['closed', 'in_review'],
  rejected: ['in_review', 'closed'],
  duplicate: ['in_review', 'closed'],
  closed: ['in_review'],
};

export function canTransition(from: ReportStatus, to: ReportStatus): boolean {
  return STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Statuses that require an explanatory note (enforced in SQL too). */
export const NOTE_REQUIRED: ReportStatus[] = ['needs_info', 'rejected', 'duplicate'];

export type StatusGroup = 'open' | 'in_progress' | 'resolved' | 'closed';

export function statusGroup(s: ReportStatus): StatusGroup {
  if (['submitted', 'acknowledged', 'in_review', 'assigned', 'needs_info'].includes(s)) return 'open';
  if (s === 'in_progress') return 'in_progress';
  if (s === 'resolved' || s === 'verified') return 'resolved';
  return 'closed';
}

interface StatusMeta {
  label: string;
  /** Plain-language explanation shown to citizens */
  explain: string;
  badge: string;
  dot: string;
}

export const STATUS_META: Record<ReportStatus, StatusMeta> = {
  draft: { label: 'Draft', explain: 'Not yet submitted.', badge: 'bg-gray-500/15 text-gray-700 dark:text-gray-300 border-gray-500/25', dot: 'bg-gray-400' },
  submitted: { label: 'Submitted', explain: 'Reported on CivicSense. Waiting for the responsible authority to act.', badge: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/25', dot: 'bg-blue-400' },
  acknowledged: { label: 'Acknowledged', explain: 'The authority has seen this report.', badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/25', dot: 'bg-violet-400' },
  in_review: { label: 'In review', explain: 'The authority is reviewing the details.', badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/25', dot: 'bg-violet-400' },
  assigned: { label: 'Assigned', explain: 'Assigned to a department or officer.', badge: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/25', dot: 'bg-indigo-400' },
  in_progress: { label: 'In progress', explain: 'Work is under way.', badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25', dot: 'bg-amber-400' },
  needs_info: { label: 'Needs info', explain: 'The authority asked the reporter for more information.', badge: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/25', dot: 'bg-orange-400' },
  resolved: { label: 'Resolved', explain: 'The authority says this is fixed. Waiting for citizens to verify.', badge: 'bg-green-500/15 text-green-700 dark:text-green-300 border-green-500/25', dot: 'bg-green-400' },
  verified: { label: 'Verified fixed', explain: 'The reporter confirmed the fix.', badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30', dot: 'bg-emerald-400' },
  rejected: { label: 'Rejected', explain: 'The authority declined this report.', badge: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/25', dot: 'bg-red-400' },
  duplicate: { label: 'Duplicate', explain: 'Merged into an existing report of the same issue.', badge: 'bg-gray-500/15 text-gray-700 dark:text-gray-300 border-gray-500/25', dot: 'bg-gray-400' },
  closed: { label: 'Closed', explain: 'No further action expected.', badge: 'bg-gray-500/15 text-gray-700 dark:text-gray-300 border-gray-500/25', dot: 'bg-gray-500' },
};

/** The happy path shown as a progress rail on the detail page. */
export const LIFECYCLE_RAIL: ReportStatus[] = ['submitted', 'acknowledged', 'assigned', 'in_progress', 'resolved', 'verified'];

export function railIndex(s: ReportStatus): number {
  const order: Partial<Record<ReportStatus, number>> = {
    submitted: 0, acknowledged: 1, in_review: 1, needs_info: 1, assigned: 2, in_progress: 3, resolved: 4, verified: 5, closed: 5,
  };
  return order[s] ?? -1;
}

export const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'Any status' },
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed / rejected' },
];
