import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '~/components/providers/ThemeProvider';
import { radius, space } from '~/lib/theme';
import { Text } from './Text';

/** A white card with a hairline border, as on the website. Most surfaces are flat. */
export function Card({ children, style, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, boxShadow: colors.shadow }, padded && styles.padded, style]}>
      {children}
    </View>
  );
}

/** A titled card section. The title is the place the eye lands; the hint explains why it matters. */
export function Section({ title, hint, right, children, style }: { title: string; hint?: string; right?: ReactNode; children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Card style={style}>
      <View style={styles.sectionHead}>
        <View style={{ flex: 1 }}>
          <Text variant="heading" accessibilityRole="header">{title}</Text>
          {hint ? <Text variant="small" tone="muted" style={{ marginTop: 2 }}>{hint}</Text> : null}
        </View>
        {right}
      </View>
      {children ? <View style={{ marginTop: space.md }}>{children}</View> : null}
    </Card>
  );
}

export type NoticeTone = 'info' | 'warning' | 'success' | 'danger';

const NOTICE_ICON: Record<NoticeTone, LucideIcon> = { info: Info, warning: TriangleAlert, success: CircleCheck, danger: CircleAlert };

/**
 * A callout. Status is carried by an icon and words, on a tinted surface with a
 * full hairline border (never a coloured bar on one side).
 */
export function Notice({ tone = 'info', title, children, icon, action, style }: {
  tone?: NoticeTone; title?: string; children?: ReactNode; icon?: LucideIcon; action?: ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const palette = {
    info: { bg: colors.infoTint, border: colors.infoBorder, fg: colors.info },
    warning: { bg: colors.warningTint, border: colors.warningBorder, fg: colors.warning },
    success: { bg: colors.successTint, border: colors.successBorder, fg: colors.success },
    danger: { bg: colors.dangerTint, border: colors.dangerBorder, fg: colors.dangerText },
  }[tone];
  const Icon = icon ?? NOTICE_ICON[tone];
  return (
    <View
      accessibilityRole={tone === 'danger' || tone === 'warning' ? 'alert' : undefined}
      style={[styles.notice, { backgroundColor: palette.bg, borderColor: palette.border }, style]}
    >
      <Icon size={18} color={palette.fg} strokeWidth={2} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 4 }}>
        {title ? <Text variant="smallStrong" color={palette.fg}>{title}</Text> : null}
        {typeof children === 'string' ? <Text variant="small" tone="secondary">{children}</Text> : children}
        {action}
      </View>
    </View>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }, style]} />;
}

export function ProgressBar({ value, style }: { value: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
      style={[{ height: 4, borderRadius: 2, backgroundColor: colors.imageScrim, overflow: 'hidden' }, style]}
    >
      <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: colors.overlayText }} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth },
  padded: { padding: space.lg },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  notice: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.control, borderWidth: 1 },
});
