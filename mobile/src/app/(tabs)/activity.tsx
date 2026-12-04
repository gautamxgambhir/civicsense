import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { BadgeCheck, Bell, CheckCheck, CircleCheck, MessageSquare, MessageSquareReply, RadioTower, ShieldAlert, type LucideIcon } from 'lucide-react-native';
import { useEffect, useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { timeAgo } from '@/lib/format-core';
import type { Notification } from '@/lib/types';
import { useAuth } from '~/components/providers/AuthProvider';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Button } from '~/components/ui/Button';
import { Screen } from '~/components/ui/Screen';
import { EmptyState, ErrorState, Skeleton } from '~/components/ui/States';
import { Text } from '~/components/ui/Text';
import { useToast } from '~/components/ui/Toast';
import { fetchNotifications, markNotificationsRead } from '~/lib/data';
import { friendlyError } from '~/lib/errors';
import { keys } from '~/lib/query';
import { radius, space } from '~/lib/theme';

const PAGE = 30;

function iconFor(type: string): LucideIcon {
  if (type.includes('comment')) return MessageSquare;
  if (type.includes('verif') || type.includes('resolved')) return CircleCheck;
  if (type.includes('info')) return MessageSquareReply;
  if (type.includes('moderat') || type.includes('hidden') || type.includes('removed')) return ShieldAlert;
  if (type.includes('submission') || type.includes('authority')) return BadgeCheck;
  if (type.includes('status')) return RadioTower;
  return Bell;
}

/** Updates on reports the citizen made or follows. */
export default function ActivityScreen() {
  const { colors } = useTheme();
  const { user, ready } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const q = useInfiniteQuery({
    queryKey: keys.notifications,
    queryFn: ({ pageParam }) => fetchNotifications(PAGE, pageParam || undefined),
    initialPageParam: '',
    getNextPageParam: (last) => (last.length < PAGE ? undefined : last[last.length - 1].created_at),
    enabled: Boolean(user),
  });
  const items = useMemo(() => q.data?.pages.flat() ?? [], [q.data]);
  const unread = items.filter((n) => !n.read_at).length;

  // Keep the tab badge in step with what this list just loaded.
  useEffect(() => {
    if (q.dataUpdatedAt) void queryClient.invalidateQueries({ queryKey: keys.unread });
  }, [q.dataUpdatedAt, queryClient]);

  async function markAll() {
    try {
      await markNotificationsRead();
      await Promise.all([queryClient.invalidateQueries({ queryKey: keys.notifications }), queryClient.invalidateQueries({ queryKey: keys.unread })]);
    } catch (err) {
      toast(friendlyError(err), 'error');
    }
  }

  async function open(n: Notification) {
    if (!n.read_at) {
      markNotificationsRead([n.id])
        .then(() => Promise.all([queryClient.invalidateQueries({ queryKey: keys.notifications }), queryClient.invalidateQueries({ queryKey: keys.unread })]))
        .catch(() => undefined);
    }
    if (n.report_id) router.push(`/issue/${n.report_id}`);
  }

  if (ready && !user) {
    return (
      <Screen>
        <Header unread={0} />
        <EmptyState icon={Bell} title="Updates on your reports" body="Sign in to hear when an authority acknowledges, works on or fixes the reports you made or follow."
          action={<Button label="Sign in" variant="primary" onPress={() => router.push({ pathname: '/auth/sign-in', params: { next: '/activity' } })} />} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header unread={unread} onMarkAll={unread ? markAll : undefined} />
      <FlatList
        data={items}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{ paddingBottom: 32, paddingTop: space.sm }}
        renderItem={({ item }) => <Row n={item} onPress={() => open(item)} />}
        onEndReachedThreshold={0.5}
        onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && void q.fetchNextPage()}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} colors={[colors.accent]} progressBackgroundColor={colors.surface} />}
        ListEmptyComponent={
          q.isLoading ? (
            <View style={{ padding: space.lg, gap: space.md }}>{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} height={64} round={radius.card} />)}</View>
          ) : q.isError ? (
            <ErrorState error={q.error} onRetry={() => void q.refetch()} />
          ) : (
            <EmptyState icon={Bell} title="No updates yet" body="When something happens on a report you made or follow, it shows up here." />
          )
        }
        ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.accent} style={{ marginVertical: space.xl }} /> : undefined}
      />
    </Screen>
  );
}

function Header({ unread, onMarkAll }: { unread: number; onMarkAll?: () => void }) {
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text variant="title" accessibilityRole="header">Activity</Text>
        <Text variant="small" tone="muted">{unread ? `${unread} unread` : 'Updates on reports you made or follow'}</Text>
      </View>
      {onMarkAll ? <Button label="Mark all read" icon={CheckCheck} size="sm" variant="ghost" onPress={onMarkAll} /> : null}
    </View>
  );
}

function Row({ n, onPress }: { n: Notification; onPress: () => void }) {
  const { colors } = useTheme();
  const Icon = iconFor(n.type);
  const unread = !n.read_at;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? 'Unread. ' : ''}${n.title}. ${n.body}. ${timeAgo(n.created_at)}`}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.pressed : unread ? colors.surface : 'transparent' }]}
    >
      <View style={[styles.icon, { backgroundColor: unread ? colors.accentTint : colors.input }]}>
        <Icon size={18} color={unread ? colors.accent : colors.textMuted} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant={unread ? 'bodyStrong' : 'body'} numberOfLines={2}>{n.title}</Text>
        {n.body ? <Text variant="small" tone="secondary" numberOfLines={3}>{n.body}</Text> : null}
        <Text variant="caption" tone="muted">{timeAgo(n.created_at)}</Text>
      </View>
      {unread ? <View style={[styles.dot, { backgroundColor: colors.accent }]} accessibilityElementsHidden /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 9, height: 9, borderRadius: 5, marginTop: 6 },
});
