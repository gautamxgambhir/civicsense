import { router } from 'expo-router';
import { ArrowBigUp, MessageSquare } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { placeLabel, timeAgo } from '@/lib/format-core';
import type { ReportStatus } from '@/lib/types';
import { useCategories } from '~/components/providers/useCategories';
import { useTheme } from '~/components/providers/ThemeProvider';
import { StatusBadge } from '~/components/ui/Badges';
import { CategoryTile } from '~/components/ui/CategoryIcon';
import { Text } from '~/components/ui/Text';
import { radius, space } from '~/lib/theme';

export interface RowReport {
  id: string;
  public_code?: string;
  title: string;
  status: ReportStatus;
  category_slug: string;
  city?: string | null;
  locality?: string | null;
  address?: string | null;
  created_at: string;
  support_count?: number;
  comment_count?: number;
  moderation_state?: string;
}

/** A compact report row for lists (my reports, saved, following). */
export function ReportRow({ report, note }: { report: RowReport; note?: string }) {
  const { colors } = useTheme();
  const { bySlug } = useCategories();
  const category = bySlug(report.category_slug);
  return (
    <Pressable
      onPress={() => router.push(`/issue/${report.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${report.title}, ${placeLabel(report)}`}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceSunken : colors.surface, borderColor: colors.border }]}
    >
      <CategoryTile icon={category?.icon} color={category?.color} size={40} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="bodyStrong" numberOfLines={2}>{report.title}</Text>
        <Text variant="small" tone="muted" numberOfLines={1}>
          {[report.public_code, placeLabel(report), timeAgo(report.created_at)].filter(Boolean).join(' · ')}
        </Text>
        <View style={styles.foot}>
          <StatusBadge status={report.status} />
          {report.moderation_state === 'pending_review' ? <Text variant="caption" tone="warning">Waiting for moderator review</Text> : null}
          {report.moderation_state === 'hidden' || report.moderation_state === 'removed' ? <Text variant="caption" tone="danger">Hidden by a moderator</Text> : null}
          <View style={{ flex: 1 }} />
          {report.support_count != null ? (
            <View style={styles.count}>
              <ArrowBigUp size={15} color={colors.textMuted} strokeWidth={2} />
              <Text variant="caption" tone="muted">{report.support_count}</Text>
            </View>
          ) : null}
          {report.comment_count != null ? (
            <View style={styles.count}>
              <MessageSquare size={14} color={colors.textMuted} strokeWidth={2} />
              <Text variant="caption" tone="muted">{report.comment_count}</Text>
            </View>
          ) : null}
        </View>
        {note ? <Text variant="caption" tone="muted">{note}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, marginHorizontal: space.lg },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 2 },
  count: { flexDirection: 'row', alignItems: 'center', gap: 3 },
});
