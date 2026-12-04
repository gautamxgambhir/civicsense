import { useInfiniteQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { Bell, Bookmark } from 'lucide-react-native';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { timeAgo } from '@/lib/format-core';
import { ReportRow } from '~/components/feed/ReportRow';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Screen, ScreenHeader } from '~/components/ui/Screen';
import { EmptyState, ErrorState, Skeleton } from '~/components/ui/States';
import { fetchListOf, type ListKind } from '~/lib/data';
import { keys } from '~/lib/query';
import { radius, space } from '~/lib/theme';

const KINDS: Record<string, { table: ListKind; title: string; empty: string; body: string; icon: typeof Bell; note: string }> = {
  saved: { table: 'saved_reports', title: 'Saved reports', empty: 'Nothing saved yet', body: 'Tap Save on a report to keep it here.', icon: Bookmark, note: 'Saved' },
  following: { table: 'report_follows', title: 'Reports you follow', empty: 'You are not following any reports', body: 'Follow a report to get its updates in Activity.', icon: Bell, note: 'Followed' },
};
const PAGE = 20;

export default function ListScreen() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const { colors } = useTheme();
  const meta = KINDS[kind] ?? KINDS.saved;
  const q = useInfiniteQuery({
    queryKey: keys.list(meta.table),
    queryFn: ({ pageParam }) => fetchListOf(meta.table, pageParam, PAGE),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length < PAGE ? undefined : pages.length * PAGE),
  });
  const items = useMemo(() => q.data?.pages.flat() ?? [], [q.data]);

  return (
    <Screen>
      <ScreenHeader title={meta.title} />
      <FlatList
        data={items}
        keyExtractor={(r) => r.id}
        renderItem={({ item }) => <ReportRow report={item} note={`${meta.note} ${timeAgo(item.saved_at)}`} />}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        contentContainerStyle={{ paddingVertical: space.lg }}
        onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && void q.fetchNextPage()}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} colors={[colors.accent]} progressBackgroundColor={colors.surface} />}
        ListEmptyComponent={
          q.isLoading ? (
            <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} height={84} round={radius.card} />)}</View>
          ) : q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : <EmptyState icon={meta.icon} title={meta.empty} body={meta.body} />
        }
        ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.accent} style={{ marginVertical: space.xl }} /> : undefined}
      />
    </Screen>
  );
}
