/**
 * Design tokens for the app. The values are the website's (web/styles/globals.css):
 * white cards on a cool pale-grey page, one deep-teal action colour, a mint tint
 * for selected things. Dark is its own palette, not an inversion.
 */
import type { ReportStatus, Severity } from '@/lib/types';

export type ColorScheme = 'light' | 'dark';

const light = {
  page: '#F3F7FA',
  surface: '#FFFFFF',
  surfaceSunken: '#F8FAFC',
  pressed: '#F1F5F8',
  input: '#EDF1F6',
  muted: '#E1E7EE',
  mutedStrong: '#D0D8E1',
  mutedStronger: '#BAC4CF',
  borderSubtle: '#ECF1F5',
  border: '#E2E8EF',
  borderStrong: '#C6CFD9',
  text: '#111827',
  textSecondary: '#475569',
  textMuted: '#5E6A7E',
  textDisabled: '#96A2B2',
  accent: '#0F6B65',
  accentPressed: '#0B5A55',
  accentText: '#0B5954',
  accentTint: '#E5F5F3',
  accentTintStrong: '#CCEBE7',
  accentBorder: '#99D1CA',
  onAccent: '#FFFFFF',
  chipOn: '#093735',
  onChipOn: '#FFFFFF',
  skyA: '#E7EEF8',
  skyB: '#CBDBF0',
  danger: '#DC2626',
  onDanger: '#FFFFFF',
  dangerText: '#B91C1C',
  dangerTint: 'rgba(239,68,68,0.10)',
  dangerBorder: 'rgba(239,68,68,0.30)',
  success: '#047857',
  successTint: 'rgba(16,185,129,0.10)',
  successBorder: 'rgba(16,185,129,0.30)',
  warning: '#B45309',
  warningTint: 'rgba(245,158,11,0.10)',
  warningBorder: 'rgba(245,158,11,0.35)',
  info: '#0369A1',
  infoTint: 'rgba(14,165,233,0.08)',
  infoBorder: 'rgba(14,165,233,0.25)',
  scrim: 'rgba(15,23,42,0.45)',
  inverse: '#0F1A24',
  onInverse: '#FFFFFF',
  inverseSuccess: '#6EE7B7',
  inverseDanger: '#FCA5A5',
  overlayText: '#FFFFFF',
  imageScrim: 'rgba(0,0,0,0.45)',
  imageScrimStrong: 'rgba(0,0,0,0.62)',
  imageScrimLight: 'rgba(0,0,0,0.28)',
  errorScrim: 'rgba(127,29,29,0.78)',
  mediaBackground: '#050708',
  shadow: '0px 1px 2px rgba(16,24,40,0.05), 0px 1px 3px rgba(16,24,40,0.04)',
  shadowPop: '0px 16px 36px -12px rgba(16,24,40,0.22), 0px 4px 10px -4px rgba(16,24,40,0.08)',
};

export type Palette = typeof light;

const dark: Palette = {
  page: '#0A0F14',
  surface: '#111820',
  surfaceSunken: '#0E141B',
  pressed: '#171F29',
  input: '#1C2530',
  muted: '#26313E',
  mutedStrong: '#34404F',
  mutedStronger: '#475566',
  borderSubtle: '#1B242F',
  border: '#232E3B',
  borderStrong: '#364353',
  text: '#E6EDF3',
  textSecondary: '#B2BECC',
  textMuted: '#8897A9',
  textDisabled: '#586677',
  accent: '#3EC9B6',
  accentPressed: '#28AE9D',
  accentText: '#7DDECF',
  accentTint: '#0A2A28',
  accentTintStrong: '#0D3A37',
  accentBorder: '#125E58',
  onAccent: '#041E1B',
  chipOn: '#E6EDF3',
  onChipOn: '#0A0F14',
  skyA: '#131E2C',
  skyB: '#0F1A26',
  danger: '#F87171',
  onDanger: '#2A0A0A',
  dangerText: '#FCA5A5',
  dangerTint: 'rgba(239,68,68,0.12)',
  dangerBorder: 'rgba(239,68,68,0.35)',
  success: '#6EE7B7',
  successTint: 'rgba(16,185,129,0.12)',
  successBorder: 'rgba(16,185,129,0.35)',
  warning: '#FCD34D',
  warningTint: 'rgba(245,158,11,0.12)',
  warningBorder: 'rgba(245,158,11,0.35)',
  info: '#7DD3FC',
  infoTint: 'rgba(14,165,233,0.10)',
  infoBorder: 'rgba(14,165,233,0.30)',
  scrim: 'rgba(0,0,0,0.6)',
  inverse: '#E6EDF3',
  onInverse: '#0A0F14',
  inverseSuccess: '#047857',
  inverseDanger: '#B91C1C',
  overlayText: '#FFFFFF',
  imageScrim: 'rgba(0,0,0,0.45)',
  imageScrimStrong: 'rgba(0,0,0,0.62)',
  imageScrimLight: 'rgba(0,0,0,0.28)',
  errorScrim: 'rgba(127,29,29,0.78)',
  mediaBackground: '#050708',
  shadow: '0px 0px 0px rgba(0,0,0,0)',
  shadowPop: '0px 18px 44px -10px rgba(0,0,0,0.65)',
};

export const palettes: Record<ColorScheme, Palette> = { light, dark };

export const radius = { sm: 6, thumb: 8, control: 10, card: 14, sheet: 18, pill: 999 } as const;
export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;
/** Minimum touch target (Material guidance is 48dp). */
export const TOUCH = 48;

/** Inter is embedded at build time (app.json expo-font plugin) as one family with five weights. */
export const FONT = 'Inter';

export const type = {
  display: { fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -0.8 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '800', letterSpacing: -0.4 },
  headline: { fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.3 },
  heading: { fontSize: 17, lineHeight: 23, fontWeight: '700', letterSpacing: -0.15 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400', letterSpacing: 0 },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: '600', letterSpacing: 0 },
  small: { fontSize: 13, lineHeight: 18, fontWeight: '400', letterSpacing: 0 },
  smallStrong: { fontSize: 13, lineHeight: 18, fontWeight: '600', letterSpacing: 0 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500', letterSpacing: 0.1 },
  button: { fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: 0 },
  mono: { fontSize: 13, lineHeight: 18, fontWeight: '500', letterSpacing: 0.2 },
} as const;

export type TypeVariant = keyof typeof type;

/** Tailwind palette steps used by the website's status and severity badges. */
const tw = {
  gray: { 300: '#D1D5DB', 400: '#9CA3AF', 500: '107,114,128', 700: '#374151' },
  blue: { 300: '#93C5FD', 400: '#60A5FA', 500: '59,130,246', 700: '#1D4ED8' },
  violet: { 300: '#C4B5FD', 400: '#A78BFA', 500: '139,92,246', 700: '#6D28D9' },
  indigo: { 300: '#A5B4FC', 400: '#818CF8', 500: '99,102,241', 700: '#4338CA' },
  amber: { 300: '#FCD34D', 400: '#FBBF24', 500: '245,158,11', 700: '#B45309' },
  orange: { 300: '#FDBA74', 400: '#FB923C', 500: '249,115,22', 700: '#C2410C' },
  green: { 300: '#86EFAC', 400: '#4ADE80', 500: '34,197,94', 700: '#15803D' },
  emerald: { 300: '#6EE7B7', 400: '#34D399', 500: '16,185,129', 700: '#047857' },
  red: { 300: '#FCA5A5', 400: '#F87171', 500: '239,68,68', 700: '#B91C1C' },
  sky: { 300: '#7DD3FC', 400: '#38BDF8', 500: '14,165,233', 700: '#0369A1' },
} as const;
type Hue = keyof typeof tw;

export interface Tone {
  text: string;
  bg: string;
  border: string;
  dot: string;
}

function tone(hue: Hue, scheme: ColorScheme): Tone {
  const c = tw[hue];
  return {
    text: scheme === 'dark' ? c[300] : c[700],
    bg: `rgba(${c[500]},0.15)`,
    border: `rgba(${c[500]},0.28)`,
    dot: c[400],
  };
}

const STATUS_HUE: Record<ReportStatus, Hue> = {
  draft: 'gray', submitted: 'blue', acknowledged: 'violet', in_review: 'violet', assigned: 'indigo',
  in_progress: 'amber', needs_info: 'orange', resolved: 'green', verified: 'emerald', rejected: 'red',
  duplicate: 'gray', closed: 'gray',
};

export function statusTone(status: ReportStatus, scheme: ColorScheme): Tone {
  return tone(STATUS_HUE[status] ?? 'gray', scheme);
}

const SEVERITY_HUE: Record<Severity, Hue> = { low: 'green', medium: 'amber', high: 'orange', critical: 'red' };

export function severityTone(severity: Severity, scheme: ColorScheme): Tone {
  return tone(SEVERITY_HUE[severity], scheme);
}

export type SubmissionToneName = 'neutral' | 'action' | 'pending' | 'success' | 'warning' | 'danger';
const SUBMISSION_HUE: Record<SubmissionToneName, Hue> = {
  neutral: 'gray', action: 'amber', pending: 'sky', success: 'emerald', warning: 'orange', danger: 'red',
};

export function submissionTone(name: SubmissionToneName, scheme: ColorScheme): Tone {
  return tone(SUBMISSION_HUE[name], scheme);
}

/** Category colours are bright (built for dark). On light surfaces the ink is mixed darker, as on the website. */
export function categoryInk(hex: string | null | undefined, scheme: ColorScheme): string {
  const color = hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#94A3B8';
  if (scheme === 'dark') return color;
  const n = parseInt(color.slice(1), 16);
  const mix = (v: number) => Math.round(v * 0.58).toString(16).padStart(2, '0');
  return `#${mix((n >> 16) & 255)}${mix((n >> 8) & 255)}${mix(n & 255)}`;
}

/** A colour from the palette at a given opacity, e.g. for gradient stops that fade out. */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export function categoryTile(hex: string | null | undefined, scheme: ColorScheme): string {
  const color = hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#94A3B8';
  const n = parseInt(color.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${scheme === 'dark' ? 0.16 : 0.15})`;
}
