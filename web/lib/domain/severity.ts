import type { Severity, Urgency } from '@/lib/types';

export const SEVERITIES: Severity[] = ['low', 'medium', 'high', 'critical'];
export const URGENCIES: Urgency[] = ['routine', 'soon', 'urgent', 'emergency'];

export const SEVERITY_META: Record<Severity, { label: string; dot: string; text: string; hint: string }> = {
  low: { label: 'Low', dot: 'bg-green-500', text: 'text-green-600 dark:text-green-400', hint: 'Inconvenience, no safety risk' },
  medium: { label: 'Medium', dot: 'bg-amber-400', text: 'text-amber-700 dark:text-amber-300', hint: 'Affects daily use, minor risk' },
  high: { label: 'High', dot: 'bg-orange-500', text: 'text-orange-600 dark:text-orange-400', hint: 'Safety risk or affects many people' },
  critical: { label: 'Critical', dot: 'bg-red-500', text: 'text-red-600 dark:text-red-400', hint: 'Immediate danger to life or property' },
};

export const URGENCY_LABEL: Record<Urgency, string> = {
  routine: 'Routine',
  soon: 'Soon',
  urgent: 'Urgent',
  emergency: 'Emergency',
};
