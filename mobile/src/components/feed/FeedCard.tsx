import { router } from 'expo-router';
import { ArrowBigUp, Bookmark, Building2, CircleCheck, MapPin, MessageSquare, Share2 } from 'lucide-react-native';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatDistance, placeLabel, timeAgo } from '@/lib/format-core';
import type { FeedItem } from '@/lib/types';
import { useCategories } from '~/components/providers/useCategories';
import { useTheme } from '~/components/providers/ThemeProvider';
import { PreviewThumb } from '~/components/report/PreviewThumb';
import { useInteraction } from '~/components/report/useInteraction';
import { Avatar } from '~/components/ui/Avatar';
import { SeverityTag, StatusBadge } from '~/components/ui/Badges';
import { CategoryIcon } from '~/components/ui/CategoryIcon';
import { Text } from '~/components/ui/Text';
import { shareReport } from '~/lib/share';
import { radius, space } from '~/lib/theme';

/**
 * One report in the feed, laid out like the website's card: who and when with the
 * status pill, the title, two lines of the report with a blurred photo preview,
 * its facts, then the actions. The whole card opens the report.
 */
function FeedCardInner({ item }: { item: FeedItem }) {
  const { colors } = useTheme();
  const { bySlug } = useCategories();
  const category = bySlug(item.category_slug);
  const support = useInteraction('report_supports', item.id, item.has_supported, item.support_count);
  const save = useInteraction('saved_reports', item.id, item.has_saved);
  const resolved = item.status === 'resolved' || item.status === 'verified';
  const open = () => router.push(`/issue/${item.id}`);

  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}. ${category?.name ?? ''}. ${placeLabel(item)}.`}
      accessibilityHint="Opens the report"
      style={({ pressed }) => [styles.card, { backgroundColor: pressed ? colors.surfaceSunken : colors.surface, borderColor: colors.border, boxShadow: colors.shadow }]}
    >
      <View style={styles.meta}>
        <Avatar name={item.reporter_name ?? 'Anonymous'} url={item.reporter_avatar} size={26} />
        <Text variant="smallStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{item.reporter_name ?? 'Anonymous'}</Text>
        <Text variant="small" tone="muted" numberOfLines={1} style={{ flexShrink: 0 }}>
          {` · ${timeAgo(item.created_at)}${item.distance_km != null ? ` · ${formatDistance(item.distance_km)}` : ''}`}
        </Text>
        <View style={{ flex: 1 }} />
        <StatusBadge status={item.status} />
      </View>

      <View style={styles.body}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="heading" numberOfLines={2}>{item.title}</Text>
          <Text variant="body" tone="secondary" numberOfLines={2} style={{ fontSize: 14, lineHeight: 21 }}>{item.description}</Text>
        </View>
        {item.cover_path ? <PreviewThumb blur={item.cover_blur} count={item.image_count} /> : null}
      </View>

      <View style={styles.facts}>
        <View style={styles.fact}>
          <CategoryIcon icon={category?.icon} size={15} />
          <Text variant="small" tone="secondary" numberOfLines={1}>{category?.name ?? item.category_slug}</Text>
        </View>
        <SeverityTag severity={item.severity} />
        <View style={[styles.fact, { flexShrink: 1 }]}>
          <MapPin size={15} color={colors.textMuted} strokeWidth={2} />
          <Text variant="small" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>{placeLabel(item)}</Text>
        </View>
        {item.authority_short_name ? (
          <View style={styles.fact}>
            <Building2 size={15} color={colors.textMuted} strokeWidth={2} />
            <Text variant="small" tone="secondary" numberOfLines={1}>{item.authority_short_name}</Text>
          </View>
        ) : null}
      </View>

      {resolved ? (
        <View style={styles.resolved}>
          <CircleCheck size={16} color={colors.success} strokeWidth={2.2} />
          <Text variant="small" tone="success" style={{ flex: 1, fontWeight: '600' }}>
            {item.status === 'verified' ? 'Fix verified by the reporter' : 'Marked fixed by the authority, waiting for the reporter to confirm'}
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Action
          icon={ArrowBigUp}
          label={String(support.count)}
          active={support.on}
          accessibilityLabel={`${support.on ? 'Remove your support' : 'Support this report'}, ${support.count} ${support.count === 1 ? 'supporter' : 'supporters'}`}
          onPress={support.toggle}
          filled
        />
        <Action icon={MessageSquare} label={String(item.comment_count)} accessibilityLabel={`${item.comment_count} comments`} onPress={open} />
        <Action icon={Bookmark} label={save.on ? 'Saved' : 'Save'} active={save.on} accessibilityLabel={save.on ? 'Remove from saved' : 'Save'} onPress={save.toggle} filled />
        <View style={{ flex: 1 }} />
        <Action icon={Share2} accessibilityLabel="Share" onPress={() => shareReport(item.id, item.title)} />
      </View>
    </Pressable>
  );
}

function Action({ icon: Icon, label, active, filled, onPress, accessibilityLabel }: {
  icon: typeof ArrowBigUp; label?: string; active?: boolean; filled?: boolean; onPress: () => void; accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  const fg = active ? colors.accent : colors.textSecondary;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: Boolean(active) }}
      hitSlop={4}
      style={({ pressed }) => [styles.action, { backgroundColor: active ? colors.accentTint : pressed ? colors.pressed : 'transparent' }]}
    >
      <Icon size={18} color={fg} strokeWidth={2} fill={active && filled ? fg : 'transparent'} />
      {label ? <Text variant="smallStrong" color={fg} style={{ fontWeight: '600' }}>{label}</Text> : null}
    </Pressable>
  );
}

export const FeedCard = memo(FeedCardInner);

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs, marginHorizontal: space.lg },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  body: { flexDirection: 'row', gap: space.md, marginTop: space.sm },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 6, marginTop: space.md },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' },
  resolved: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: space.md },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: space.sm, marginHorizontal: -10 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 10, borderRadius: radius.pill },
});
