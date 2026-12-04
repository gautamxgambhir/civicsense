import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { STATUS_META } from '@/lib/domain/status';
import { SEVERITY_META } from '@/lib/domain/severity';
import { SUBMISSION_META } from '@/lib/domain/submission';
import type { ReportStatus, Severity, SubmissionState } from '@/lib/types';
import { useTheme } from '~/components/providers/ThemeProvider';
import { radius, severityTone, statusTone, submissionTone } from '~/lib/theme';
import { Text } from './Text';

/** Status pill: a dot plus the word, never colour alone. Labels come from the shared status rules. */
export function StatusBadge({ status, style }: { status: ReportStatus; style?: StyleProp<ViewStyle> }) {
  const { scheme } = useTheme();
  const t = statusTone(status, scheme);
  return (
    <View style={[styles.pill, { backgroundColor: t.bg, borderColor: t.border }, style]} accessibilityLabel={`Status: ${STATUS_META[status].label}`}>
      <View style={[styles.dot, { backgroundColor: t.dot }]} />
      <Text variant="caption" color={t.text} style={styles.pillText} numberOfLines={1}>{STATUS_META[status].label}</Text>
    </View>
  );
}

export function SeverityTag({ severity }: { severity: Severity }) {
  const { scheme } = useTheme();
  const t = severityTone(severity, scheme);
  return (
    <View style={styles.inline} accessibilityLabel={`Severity: ${SEVERITY_META[severity].label}`}>
      <View style={[styles.dot, { backgroundColor: t.dot }]} />
      <Text variant="small" color={t.text} style={{ fontWeight: '600' }}>{SEVERITY_META[severity].label}</Text>
    </View>
  );
}

export function SubmissionBadge({ state, style }: { state: SubmissionState; style?: StyleProp<ViewStyle> }) {
  const { scheme } = useTheme();
  const meta = SUBMISSION_META[state];
  const t = submissionTone(meta.tone, scheme);
  return (
    <View style={[styles.pill, { backgroundColor: t.bg, borderColor: t.border }, style]}>
      <Text variant="caption" color={t.text} style={styles.pillText} numberOfLines={1}>{meta.label}</Text>
    </View>
  );
}

/** Small count bubble for tab icons and buttons. */
export function CountBubble({ count }: { count: number }) {
  const { colors } = useTheme();
  if (count <= 0) return null;
  return (
    <View style={[styles.bubble, { backgroundColor: colors.danger, borderColor: colors.surface }]}>
      <Text variant="caption" color={colors.onDanger} style={{ fontSize: 10, lineHeight: 13, fontWeight: '700' }}>
        {count > 99 ? '99+' : String(count)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 24, paddingHorizontal: 9, borderRadius: radius.pill, borderWidth: 1, alignSelf: 'flex-start' },
  pillText: { fontWeight: '600' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bubble: { position: 'absolute', top: -4, right: -9, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
