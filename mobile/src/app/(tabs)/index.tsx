import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Inbox, LocateFixed, MapPin, SearchX } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import type { FeedItem } from '@/lib/types';
import { FeedBanner } from '~/components/feed/FeedBanner';
import { FeedCard } from '~/components/feed/FeedCard';
import { FeedSkeleton } from '~/components/feed/FeedSkeleton';
import { useAuth } from '~/components/providers/AuthProvider';
import { useCategories } from '~/components/providers/useCategories';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Button } from '~/components/ui/Button';
import { CategoryIcon } from '~/components/ui/CategoryIcon';
import { Pill, PillRow } from '~/components/ui/Pill';
import { Screen } from '~/components/ui/Screen';
import { SearchBar } from '~/components/ui/SearchBar';
import { Notice } from '~/components/ui/Surface';
import { EmptyState, ErrorState } from '~/components/ui/States';
import { Text } from '~/components/ui/Text';
import { FEED_PAGE, fetchFeed, type FeedTab } from '~/lib/data';
import { getApproximatePosition, openAppSettings, requestLocationAccess, type LocationAccess } from '~/lib/location';
import { keys } from '~/lib/query';
import { space } from '~/lib/theme';

const TABS: { id: FeedTab; label: string; auth?: boolean }[] = [
  { id: 'latest', label: 'Latest' },
  { id: 'nearby', label: 'Near you' },
  { id: 'supported', label: 'Most supported' },
  { id: 'trending', label: 'Trending' },
  { id: 'following', label: 'Following', auth: true },
];

export default function HomeScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const { categories } = useCategories();
  const [tab, setTab] = useState<FeedTab>('latest');
  const [category, setCategory] = useState<string | null>(null);
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [access, setAccess] = useState<LocationAccess | 'unknown' | 'unavailable'>('unknown');
  const [locating, setLocating] = useState(false);
  // What is typed, and what is searched (after a short pause in typing)
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), 400);
    return () => clearTimeout(t);
  }, [query]);

  const locate = useCallback(async (ask: boolean) => {
    setLocating(true);
    try {
      const result = ask ? await requestLocationAccess() : 'granted';
      if (result !== 'granted') {
        setAccess(result);
        return;
      }
      const fix = await getApproximatePosition();
      if (fix) {
        setPosition({ lat: fix.latitude, lng: fix.longitude });
        setAccess('granted');
      } else {
        setAccess('unavailable');
      }
    } finally {
      setLocating(false);
    }
  }, []);

  // "Near you" uses the location only once someone picks that tab.
  useEffect(() => {
    if (tab === 'nearby' && !position) void locate(false);
  }, [tab, position, locate]);

  const needsPosition = tab === 'nearby';
  const params = useMemo(
    () => ({ tab, category, search, lat: needsPosition ? position?.lat ?? null : null, lng: needsPosition ? position?.lng ?? null : null, user: user?.id ?? null }),
    [tab, category, search, needsPosition, position, user?.id],
  );

  const feed = useInfiniteQuery({
    queryKey: keys.feed(params),
    queryFn: ({ pageParam }) => fetchFeed({ tab, category, search: search || null, lat: params.lat, lng: params.lng, radiusKm: 10, limit: FEED_PAGE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length < FEED_PAGE ? undefined : pages.length * FEED_PAGE),
    enabled: !needsPosition || Boolean(position),
  });

  const items = useMemo(() => {
    const seen = new Set<string>();
    return (feed.data?.pages.flat() ?? []).filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)));
  }, [feed.data]);

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <FeedBanner heading="Community feed" subheading="Civic issues reported by people across India">
        <SearchBar
          value={query}
          onChangeText={setQuery}
          onSubmit={() => setSearch(query.trim())}
          placeholder="Search titles, descriptions, localities"
          accessibilityLabel="Search reports"
          busy={Boolean(search) && feed.isFetching && !feed.isFetchingNextPage}
        />
      </FeedBanner>
      <PillRow>
        {TABS.filter((t) => !t.auth || user).map((t) => (
          <Pill
            key={t.id}
            label={t.label}
            selected={tab === t.id}
            onPress={() => setTab(t.id)}
            accessibilityLabel={`Sort: ${t.label}`}
            variant="sort"
          />
        ))}
      </PillRow>
      <PillRow>
        <Pill label="All categories" selected={!category} onPress={() => setCategory(null)} />
        {categories.map((c) => (
          <Pill
            key={c.slug}
            label={c.name}
            selected={category === c.slug}
            onPress={() => setCategory(category === c.slug ? null : c.slug)}
            leading={<CategoryIcon icon={c.icon} size={15} color={category === c.slug ? colors.onChipOn : colors.textMuted} />}
          />
        ))}
      </PillRow>
      {needsPosition && access !== 'granted' && access !== 'unknown' ? (
        <View style={{ paddingHorizontal: space.lg }}>
          <Notice
            tone="info"
            icon={MapPin}
            title={access === 'unavailable' ? 'Your location could not be found' : 'See reports near you'}
            action={
              access === 'blocked'
                ? <Button label="Open settings" size="sm" variant="secondary" onPress={openAppSettings} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
                : <Button label="Use my location" icon={LocateFixed} size="sm" variant="primary" loading={locating} onPress={() => locate(true)} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
            }
          >
            {access === 'blocked'
              ? 'Location is turned off for CivicSense. Allow it in Settings to sort by distance.'
              : 'CivicSense uses your location only to show reports within 10 km. It is not stored.'}
          </Notice>
        </View>
      ) : null}
    </View>
  );

  const renderItem = useCallback(({ item }: { item: FeedItem }) => <FeedCard item={item} />, []);

  const waitingForPosition = needsPosition && !position;
  return (
    <Screen>
      <FlatList
        data={waitingForPosition ? [] : items}
        keyExtractor={(i) => i.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ItemSeparatorComponent={Separator}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: 32 }}
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        refreshControl={
          <RefreshControl
            refreshing={feed.isRefetching && !feed.isFetchingNextPage}
            onRefresh={() => void feed.refetch()}
            colors={[colors.accent]}
            progressBackgroundColor={colors.surface}
          />
        }
        ListEmptyComponent={
          waitingForPosition ? (
            locating ? <FeedSkeleton count={2} /> : undefined
          ) : feed.isLoading ? (
            <FeedSkeleton />
          ) : feed.isError ? (
            <ErrorState error={feed.error} onRetry={() => void feed.refetch()} />
          ) : search ? (
            <EmptyState
              icon={SearchX}
              title={`No reports match "${search}"`}
              body={category ? 'Try other words, or search all categories.' : 'Try fewer words, a locality name or a different sort.'}
              action={<Button label="Clear search" variant="secondary" onPress={() => setQuery('')} />}
            />
          ) : (
            <EmptyState
              icon={Inbox}
              title={tab === 'following' ? 'You are not following any reports yet' : category ? 'No reports in this category yet' : 'No reports here yet'}
              body={tab === 'following' ? 'Follow a report to see its updates here.' : 'Seen a civic problem? Report it and it will show up here.'}
              action={<Button label="Report an issue" variant="primary" onPress={() => router.push(user ? '/report/new' : '/auth/sign-in')} />}
            />
          )
        }
        ListFooterComponent={
          feed.isFetchingNextPage ? (
            <ActivityIndicator color={colors.accent} style={{ marginVertical: space.xl }} />
          ) : items.length > 0 && !feed.hasNextPage ? (
            <Text variant="small" tone="muted" style={styles.end}>You are all caught up.</Text>
          ) : undefined
        }
      />
    </Screen>
  );
}

function Separator() {
  return <View style={{ height: space.md }} />;
}

const styles = StyleSheet.create({
  end: { textAlign: 'center', marginTop: space.xl },
});
