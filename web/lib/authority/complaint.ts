import type { Authority, AuthorityDepartment } from '@/lib/types';
import { SEVERITY_META } from '@/lib/domain/severity';

export interface ComplaintInput {
  publicCode: string;
  title: string;
  description: string;
  categoryName: string;
  severity: keyof typeof SEVERITY_META;
  address: string;
  landmark: string;
  locality: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  latitude: number;
  longitude: number;
  reportUrl: string;
  photoCount: number;
  createdAt: string;
}

/**
 * Builds the structured complaint text a citizen pastes into (or reads out on)
 * an official channel. Only user-provided facts are included — no AI-invented
 * detail, and no reporter personal data (the citizen adds their own contact
 * details on the official portal).
 */
export function buildComplaintText(
  input: ComplaintInput,
  authority: Pick<Authority, 'name'> | null,
  department: Pick<AuthorityDepartment, 'name'> | null
): string {
  const place = [input.address, input.locality, input.city, input.state, input.pincode].filter(Boolean).join(', ');
  const lines = [
    `Subject: ${input.categoryName} — ${input.title}`,
    '',
    authority ? `To: ${authority.name}${department ? `, ${department.name}` : ''}` : null,
    '',
    `Issue: ${input.description.trim()}`,
    '',
    `Location: ${place || 'See map coordinates'}`,
    input.landmark ? `Nearest landmark: ${input.landmark}` : null,
    `GPS: ${input.latitude.toFixed(6)}, ${input.longitude.toFixed(6)} (https://www.openstreetmap.org/?mlat=${input.latitude.toFixed(6)}&mlon=${input.longitude.toFixed(6)}#map=18/${input.latitude.toFixed(6)}/${input.longitude.toFixed(6)})`,
    `Severity (as assessed by the reporter): ${SEVERITY_META[input.severity].label}`,
    `Reported on: ${new Date(input.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}`,
    input.photoCount > 0 ? `Photo evidence: ${input.photoCount} photo(s) at ${input.reportUrl}` : `Report: ${input.reportUrl}`,
    `CivicSense reference: ${input.publicCode}`,
  ];
  return lines.filter((l) => l !== null).join('\n').replace(/\n{3,}/g, '\n\n');
}
