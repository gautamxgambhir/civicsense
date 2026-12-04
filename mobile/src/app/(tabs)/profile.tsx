import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Bell, Bookmark, ChevronRight, FileText, MapPin, Settings, UserRound, type LucideIcon } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { STATUS_FILTERS } from '@/lib/domain/status';
import { ReportRow } from '~/components/feed/ReportRow';
import { useAuth } from '~/components/providers/AuthProvider';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Avatar } from '~/components/ui/Avatar';
import { Button, IconButton } from '~/components/ui/Button';
import { Pill, PillRow } from '~/components/ui/Pill';
import { Screen } from '~/components/ui/Screen';
import { EmptyState, ErrorState, Skeleton } from '~/components/ui/States';
import { Text } from '~/components/ui/Text';
import { fetchMyReports } from '~/lib/data';
import { keys } from '~/lib/query';
import { radius, space } from '~/lib/theme';

const PAGE = 20;

/** The citizen's own space: their reports and their progress first, then saved and followed lists. */
export default function ProfileScreen() {
  const { colors } = useTheme();
  const { user, profile, ready } = useAuth();
  const [status, setStatus] = useState('');

  const q = useInfiniteQuery({
    queryKey: keys.myReports(status),
    queryFn: ({ pageParam }) => fetchMyReports(pageParam, PAGE, status || null),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length < PAGE ? undefined : pages.length * PAGE),
    enabled: Boolean(user),
  });
  const totals = useQuery({ queryKey: keys.myReports('all-for-stats'), queryFn: () => fetchMyReports(0, 200, null), enabled: Boolean(user), staleTime: 60_000 });
  const items = useMemo(() => q.data?.pages.flat() ?? [], [q.data]);
  const stats = useMemo(() => {
    const all = totals.data ?? [];
    return {
      total: all.length,
      open: all.filter((r) => ['submitted', 'acknowledged', 'in_review', 'assigned', 'in_progress', 'needs_info'].includes(r.status)).length,
      fixed: all.filter((r) => r.status === 'resolved' || r.status === 'verified').length,
    };
  }, [totals.data]);

  if (ready && !user) {
    return (
      <Screen>
        <View style={styles.header}><Text variant="title" accessibilityRole="header">Profile</Text></View>
        <EmptyState icon={UserRound} title="Track your reports" body="Sign in to report issues, follow them and see when they are fixed."
          action={
            <View style={{ gap: space.sm, alignItems: 'center' }}>
              <Button label="Sign in" variant="primary" onPress={() => router.push('/auth/sign-in')} />
              <Button label="Create an account" variant="ghost" onPress={() => router.push('/auth/sign-up')} />
            </View>
          } />
        <View style={{ paddingHorizontal: space.lg }}>
          <LinkRow icon={Settings} label="Settings" onPress={() => router.push('/settings')} />
        </View>
      </Screen>
    );
  }

  const header = (
    <View style={{ gap: space.lg, paddingBottom: space.md }}>
      <View style={styles.header}>
        <Text variant="title" style={{ flex: 1 }} accessibilityRole="header">Profile</Text>
        <IconButton icon={Settings} accessibilityLabel="Settings" onPress={() => router.push('/settings')} />
      </View>
      <View style={[styles.identity, { paddingHorizontal: space.lg }]}>
        <Avatar name={profile?.display_name ?? user?.email} url={profile?.avatar_url} size={60} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline" numberOfLines={1}>{profile?.display_name ?? 'Citizen'}</Text>
          {profile?.username ? <Text variant="small" tone="muted">@{profile.username}</Text> : null}
          {profile?.home_city ? (
            <View style={styles.city}><MapPin size={14} color={colors.textMuted} /><Text variant="small" tone="muted">{profile.home_city}</Text></View>
          ) : null}
        </View>
      </View>
      <View style={[styles.stats, { marginHorizontal: space.lg, backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Stat value={stats.total} label="Reported" />
        <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
        <Stat value={stats.open} label="Open" />
        <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
        <Stat value={stats.fixed} label="Fixed" accent />
      </View>
      <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
        <LinkRow icon={Bookmark} label="Saved reports" onPress={() => router.push('/list/saved')} />
        <LinkRow icon={Bell} label="Reports you follow" onPress={() => router.push('/list/following')} />
      </View>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>
        <Text variant="heading" accessibilityRole="header">My reports</Text>
      </View>
      <PillRow>
        {STATUS_FILTERS.map((f) => <Pill key={f.value} label={f.label} selected={status === f.value} onPress={() => setStatus(f.value)} variant="sort" />)}
      </PillRow>
    </View>
  );

  return (
    <Screen>
      <FlatList
        data={items}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={header}
        renderItem={({ item }) => <ReportRow report={item} />}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        contentContainerStyle={{ paddingBottom: 32 }}
        onEndReachedThreshold={0.5}
        onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && void q.fetchNextPage()}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); void totals.refetch(); }} colors={[colors.accent]} progressBackgroundColor={colors.surface} />}
        ListEmptyComponent={
          q.isLoading ? (
            <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} height={84} round={radius.card} />)}</View>
          ) : q.isError ? (
            <ErrorState error={q.error} onRetry={() => void q.refetch()} />
          ) : (
            <EmptyState icon={FileText} title={status ? 'No reports with this status' : 'You have not reported anything yet'}
              body="Spotted a pothole, overflowing garbage or a broken streetlight? Report it in a minute."
              action={<Button label="Report an issue" variant="primary" onPress={() => router.push('/report/new')} />} />
          )
        }
        ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.accent} style={{ marginVertical: space.xl }} /> : undefined}
      />
    </Screen>
  );
}

function Stat({ value, label, accent }: { value: number; label: string; accent?: boolean }) {
  return (
    <View style={styles.stat} accessibilityLabel={`${value} ${label}`}>
      <Text variant="headline" tone={accent ? 'accent' : 'primary'} style={{ fontWeight: '800' }}>{value}</Text>
      <Text variant="caption" tone="muted">{label}</Text>
    </View>
  );
}

function LinkRow({ icon: Icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => [styles.link, { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.border }]}>
      <Icon size={19} color={colors.textSecondary} strokeWidth={2} />
      <Text variant="bodyStrong" style={{ flex: 1, fontWeight: '500' }}>{label}</Text>
      <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingTop: space.md },
  identity: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  city: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stats: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, paddingVertical: space.md },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statDivider: { width: StyleSheet.hairlineWidth, height: 32 },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.lg, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth },
});
