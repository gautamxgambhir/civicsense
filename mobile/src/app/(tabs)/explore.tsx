import { Camera, Map, Marker, type CameraRef, type PressEvent, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowRight, Crosshair, LocateFixed, MapPin, MapPinned, Navigation, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Platform, Pressable, StyleSheet, View, type LayoutChangeEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDistance, placeLabel, timeAgo } from '@/lib/format-core';
import type { FeedItem } from '@/lib/types';
import { mapStyle, prepareMapRequests } from '~/components/map/mapStyle';
import { useCategories } from '~/components/providers/useCategories';
import { useTheme } from '~/components/providers/ThemeProvider';
import { SeverityTag, StatusBadge } from '~/components/ui/Badges';
import { Button, IconButton } from '~/components/ui/Button';
import { CategoryIcon, CategoryTile } from '~/components/ui/CategoryIcon';
import { Pill, PillRow } from '~/components/ui/Pill';
import { SearchBar } from '~/components/ui/SearchBar';
import { EmptyState } from '~/components/ui/States';
import { Text } from '~/components/ui/Text';
import { useToast } from '~/components/ui/Toast';
import { INDIA_CENTER, inIndia } from '~/lib/config';
import { fetchFeed, fetchMapReports, fetchReportCard, searchPlaces, type MapPoint, type Place } from '~/lib/data';
import { getApproximatePosition, getCurrentFix, type Fix } from '~/lib/location';
import { keys } from '~/lib/query';
import { radius, space, statusTone } from '~/lib/theme';

const STATUS_FILTERS = [
  { value: '', label: 'Any status' },
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'resolved', label: 'Resolved' },
];

const NEAR_RADII = [2, 5, 10];

interface View_ { minLat: number; minLng: number; maxLat: number; maxLng: number; zoom: number }

/** Web-Mercator y for a latitude, so a map tap can be compared with pins in screen pixels. */
function mercY(lat: number): number {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + r / 2));
}

/** Every public report on a map. Pins are grouped on the server as you zoom out. */
export default function ExploreScreen() {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { categories, bySlug } = useCategories();
  const camera = useRef<CameraRef>(null);
  const [view, setView] = useState<View_ | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [placeQuery, setPlaceQuery] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [placeBusy, setPlaceBusy] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // "Near me": the person's position and the list of reports around it
  const [me, setMe] = useState<Fix | null>(null);
  const [nearOpen, setNearOpen] = useState(false);
  const [nearKm, setNearKm] = useState(5);
  prepareMapRequests();
  const style = useMemo(() => mapStyle(scheme, colors), [scheme, colors]);

  const points = useQuery({
    queryKey: keys.map({ view, category, status }),
    queryFn: () => fetchMapReports(view!, view!.zoom, category, status),
    enabled: Boolean(view),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  const card = useQuery({
    queryKey: ['map-card', selected],
    queryFn: () => fetchReportCard(selected!),
    enabled: Boolean(selected),
  });

  const near = useQuery({
    queryKey: ['map-near', me?.latitude, me?.longitude, nearKm, category, status],
    queryFn: () => fetchFeed({ tab: 'nearby', lat: me!.latitude, lng: me!.longitude, radiusKm: nearKm, category, status: status || null, limit: 30 }),
    enabled: nearOpen && Boolean(me),
    placeholderData: keepPreviousData,
  });

  const onRegion = useCallback((e: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    const { bounds, zoom } = e.nativeEvent;
    const [west, south, east, north] = bounds;
    setView({ minLat: south, minLng: west, maxLat: north, maxLng: east, zoom });
  }, []);

  async function locate(): Promise<Fix | null> {
    setLocating(true);
    try {
      const fix = await getCurrentFix();
      setMe(fix);
      camera.current?.flyTo({ center: [fix.longitude, fix.latitude], zoom: 14, duration: 900 });
      return fix;
    } catch (err) {
      toast((err as Error).message, 'error');
      return null;
    } finally {
      setLocating(false);
    }
  }

  async function openNearMe() {
    setSelected(null);
    Keyboard.dismiss();
    if (nearOpen) {
      setNearOpen(false);
      return;
    }
    const fix = me ?? (await locate());
    if (!fix) return;
    if (me) camera.current?.flyTo({ center: [fix.longitude, fix.latitude], zoom: 13, duration: 700 });
    setNearOpen(true);
  }

  function selectPin(id: string) {
    setNearOpen(false);
    setSelected(id);
  }

  /**
   * A tap on the map picks the pin under the finger (within a finger's width). The map's own pin
   * taps are not reliable on every Android device, so this is what opens a report.
   */
  function onMapPress(e: NativeSyntheticEvent<PressEvent>) {
    const pts = points.data ?? [];
    if (!view || !size.width || !pts.length) {
      setSelected(null);
      return;
    }
    const [tx, ty] = e.nativeEvent.point;
    const top = mercY(view.maxLat);
    const span = top - mercY(view.minLat) || 1;
    const lngSpan = view.maxLng - view.minLng || 1;
    let best: MapPoint | null = null;
    let bestD = Infinity;
    for (const p of pts) {
      const x = ((p.longitude - view.minLng) / lngSpan) * size.width;
      const y = ((top - mercY(p.latitude)) / span) * size.height;
      const reach = p.kind === 'cluster' ? clusterSize(p.count) / 2 + 10 : 26;
      const d = Math.hypot(x - tx, y - ty);
      if (d <= reach && d < bestD) {
        best = p;
        bestD = d;
      }
    }
    if (!best) setSelected(null);
    else if (best.kind === 'cluster') openCluster(best);
    else if (best.id) selectPin(best.id);
  }

  // "Jump to a place", as on the website's map: the website's place search, after a short pause in typing.
  useEffect(() => {
    const q = placeQuery.trim();
    if (q.length < 3) {
      setPlaces([]);
      setPlaceError(null);
      return;
    }
    const t = setTimeout(async () => {
      setPlaceBusy(true);
      try {
        const centre = view ? { lat: (view.minLat + view.maxLat) / 2, lng: (view.minLng + view.maxLng) / 2 } : null;
        const found = await searchPlaces(q, view && view.zoom > 8 ? centre : null);
        setPlaces(found.slice(0, 5));
        setPlaceError(found.length ? null : 'No places found. Try a nearby landmark or area name.');
      } catch {
        setPlaces([]);
        setPlaceError('Place search is unavailable right now. Move the map instead.');
      } finally {
        setPlaceBusy(false);
      }
    }, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeQuery]);

  function jumpTo(p: Place) {
    camera.current?.flyTo({ center: [p.longitude, p.latitude], zoom: 14.5, duration: 900 });
    setPlaceQuery('');
    setPlaces([]);
    Keyboard.dismiss();
  }

  // Open on the person's own area when location is already allowed (never prompts here).
  const centred = useRef(false);
  function onMapReady() {
    if (centred.current) return;
    centred.current = true;
    getApproximatePosition()
      .then((fix) => {
        if (fix && inIndia(fix.latitude, fix.longitude)) camera.current?.jumpTo({ center: [fix.longitude, fix.latitude], zoom: 11.5 });
      })
      .catch(() => undefined);
  }

  function openCluster(p: MapPoint) {
    camera.current?.easeTo({ center: [p.longitude, p.latitude], zoom: Math.min(18, (view?.zoom ?? 5) + 2.5), duration: 500 });
  }

  if (Platform.OS === 'web') {
    return <EmptyState icon={MapPinned} title="The map runs on Android" body="Open the app on a phone to explore reports on the map." />;
  }

  const report = card.data;
  const category_ = report ? bySlug(report.category_slug) : undefined;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }} onLayout={(e: LayoutChangeEvent) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={style}
        logo={false}
        compass
        compassPosition={{ top: insets.top + 120, right: 12 }}
        touchPitch={false}
        attributionPosition={{ bottom: 8, left: 8 }}
        onRegionDidChange={onRegion}
        onDidFinishLoadingMap={onMapReady}
        onPress={onMapPress}
        accessibilityLabel="Map of reports"
      >
        <Camera ref={camera} initialViewState={{ center: [INDIA_CENTER.longitude, INDIA_CENTER.latitude], zoom: 4.2 }} minZoom={3} maxZoom={19} />
        {(points.data ?? []).map((p, i) =>
          p.kind === 'cluster' ? (
            <Marker key={`c-${p.latitude.toFixed(4)}-${p.longitude.toFixed(4)}-${i}`} lngLat={[p.longitude, p.latitude]} onPress={() => openCluster(p)}>
              <View style={[styles.cluster, { backgroundColor: colors.accent, borderColor: colors.surface, width: clusterSize(p.count), height: clusterSize(p.count) }]}
                accessibilityLabel={`${p.count} reports here. Zoom in`}>
                <Text variant="smallStrong" color={colors.onAccent}>{p.count > 999 ? '999+' : p.count}</Text>
              </View>
            </Marker>
          ) : p.id ? (
            <Marker key={p.id} lngLat={[p.longitude, p.latitude]} anchor="center" onPress={() => selectPin(p.id!)}>
              <View style={[
                styles.point,
                { backgroundColor: colors.surface, borderColor: p.status ? statusTone(p.status, scheme).dot : colors.borderStrong },
                selected === p.id && { borderColor: colors.accent, borderWidth: 3, transform: [{ scale: 1.15 }] },
              ]} accessibilityLabel={p.title ?? 'Report'}>
                <CategoryIcon icon={bySlug(p.category_slug)?.icon} size={15} color={colors.text} />
              </View>
            </Marker>
          ) : null,
        )}
        {me ? (
          <Marker key="me" lngLat={[me.longitude, me.latitude]} anchor="center">
            <View style={[styles.me, { backgroundColor: colors.info, borderColor: colors.surface }]} accessibilityLabel="You are here" />
          </Marker>
        ) : null}
      </Map>

      <View style={[styles.top, { paddingTop: insets.top + space.sm }]} pointerEvents="box-none">
        <View style={[styles.search, { boxShadow: colors.shadowPop }]}>
          <SearchBar value={placeQuery} onChangeText={setPlaceQuery} placeholder="Jump to a place" accessibilityLabel="Jump to a place" busy={placeBusy} />
          {places.length > 0 ? (
            <View style={[styles.results, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityRole="list">
              {places.map((p, i) => (
                <Pressable key={`${p.latitude},${p.longitude},${i}`} onPress={() => jumpTo(p)} accessibilityRole="button"
                  style={({ pressed }) => [styles.result, { backgroundColor: pressed ? colors.pressed : 'transparent', borderTopColor: colors.borderSubtle, borderTopWidth: i ? StyleSheet.hairlineWidth : 0 }]}>
                  <MapPin size={18} color={colors.textMuted} strokeWidth={2} />
                  <Text variant="small" style={{ flex: 1 }} numberOfLines={2}>{p.displayName}</Text>
                </Pressable>
              ))}
            </View>
          ) : placeError && placeQuery.trim().length >= 3 ? (
            <View style={[styles.results, styles.resultNote, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text variant="small" tone="muted">{placeError}</Text>
            </View>
          ) : null}
        </View>
        <PillRow>
          <Pill label="All categories" selected={!category} onPress={() => setCategory(null)} />
          {categories.map((c) => (
            <Pill key={c.slug} label={c.name} selected={category === c.slug} onPress={() => setCategory(category === c.slug ? null : c.slug)}
              leading={<CategoryIcon icon={c.icon} size={15} color={category === c.slug ? colors.onChipOn : colors.textMuted} />} />
          ))}
        </PillRow>
        <PillRow>
          <Pill label="Near me" icon={Navigation} selected={nearOpen} onPress={openNearMe} variant="sort"
            accessibilityLabel={nearOpen ? 'Hide reports near me' : 'Show reports near me'} />
          {STATUS_FILTERS.map((s) => <Pill key={s.value} label={s.label} selected={status === s.value} onPress={() => setStatus(s.value)} variant="sort" />)}
          {points.data ? (
            <View style={[styles.count, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {points.isFetching ? <ActivityIndicator size="small" color={colors.accent} /> : <MapPinned size={14} color={colors.accent} strokeWidth={2} />}
              <Text variant="caption" tone="secondary">{points.data.reduce((n, p) => n + (p.kind === 'cluster' ? p.count : 1), 0)} in view</Text>
            </View>
          ) : null}
        </PillRow>
      </View>

      <View style={[styles.fab, { bottom: selected ? 188 : nearOpen ? NEAR_PANEL + 24 : 24 }]}>
        <Pressable onPress={() => void locate()} accessibilityRole="button" accessibilityLabel="Show my location"
          style={({ pressed }) => [styles.fabButton, { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.border, boxShadow: colors.shadowPop }]}>
          {locating ? <ActivityIndicator color={colors.accent} /> : <LocateFixed size={22} color={colors.accent} strokeWidth={2.1} />}
        </Pressable>
      </View>

      {nearOpen && !selected ? (
        <View style={[styles.near, { height: NEAR_PANEL, backgroundColor: colors.surface, borderColor: colors.border, boxShadow: colors.shadowPop }]}>
          <View style={styles.nearHead}>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" accessibilityRole="header">Reports near you</Text>
              <Text variant="caption" tone="muted">
                {near.data ? `${near.data.length}${near.data.length === 30 ? '+' : ''} within ${nearKm} km, closest first` : `Within ${nearKm} km`}
              </Text>
            </View>
            <IconButton icon={X} size={36} accessibilityLabel="Close the list" onPress={() => setNearOpen(false)} />
          </View>
          <PillRow style={{ paddingHorizontal: space.lg }}>
            {NEAR_RADII.map((km) => (
              <Pill key={km} label={`${km} km`} selected={nearKm === km} onPress={() => setNearKm(km)} accessibilityLabel={`Within ${km} kilometres`} />
            ))}
          </PillRow>
          {near.isLoading ? (
            <View style={styles.sheetLoading}><ActivityIndicator color={colors.accent} /></View>
          ) : near.isError ? (
            <View style={styles.nearEmpty}>
              <Text variant="small" tone="muted">Could not load nearby reports.</Text>
              <Button label="Try again" size="sm" variant="secondary" onPress={() => void near.refetch()} />
            </View>
          ) : (
            <FlatList
              data={near.data ?? []}
              keyExtractor={(r) => r.id}
              renderItem={({ item }) => <NearRow item={item} onShow={() => {
                camera.current?.flyTo({ center: [item.longitude, item.latitude], zoom: 16, duration: 700 });
                selectPin(item.id);
              }} />}
              contentContainerStyle={{ paddingBottom: space.md }}
              ListEmptyComponent={
                <View style={styles.nearEmpty}>
                  <Crosshair size={22} color={colors.textMuted} strokeWidth={2} />
                  <Text variant="small" tone="muted" style={{ textAlign: 'center' }}>
                    {nearKm < 10 ? `No reports within ${nearKm} km. Try a wider distance.` : 'No reports within 10 km yet.'}
                  </Text>
                </View>
              }
            />
          )}
        </View>
      ) : null}

      {selected ? (
        <Pressable
          onPress={() => report && router.push(`/issue/${report.id}`)}
          accessibilityRole="button"
          accessibilityLabel={report ? `Open report: ${report.title}` : 'Loading report'}
          style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border, boxShadow: colors.shadowPop }]}
        >
          {card.isLoading || !report ? (
            <View style={styles.sheetLoading}><ActivityIndicator color={colors.accent} /></View>
          ) : (
            <>
              <View style={styles.sheetHead}>
                <CategoryTile icon={category_?.icon} color={category_?.color} size={40} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong" numberOfLines={2}>{report.title}</Text>
                  <Text variant="small" tone="muted" numberOfLines={1}>{placeLabel(report)} · {timeAgo(report.created_at)}</Text>
                </View>
                <IconButton icon={X} size={36} accessibilityLabel="Close" onPress={() => setSelected(null)} />
              </View>
              <View style={styles.sheetFacts}>
                <StatusBadge status={report.status} />
                <SeverityTag severity={report.severity} />
                <Text variant="caption" tone="muted">{report.support_count} supporters</Text>
              </View>
              <Button label="Open report" trailingIcon={ArrowRight} variant="primary" onPress={() => router.push(`/issue/${report.id}`)} fullWidth />
            </>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const NEAR_PANEL = 340;

/** One nearby report: tap the row to open it, or the pin button to show it on the map. */
function NearRow({ item, onShow }: { item: FeedItem; onShow: () => void }) {
  const { colors } = useTheme();
  const { bySlug } = useCategories();
  const c = bySlug(item.category_slug);
  return (
    <Pressable
      onPress={() => router.push(`/issue/${item.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${formatDistance(item.distance_km)} away`}
      style={({ pressed }) => [styles.nearRow, { backgroundColor: pressed ? colors.pressed : 'transparent', borderTopColor: colors.borderSubtle }]}
    >
      <CategoryTile icon={c?.icon} color={c?.color} size={36} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="smallStrong" numberOfLines={1}>{item.title}</Text>
        <View style={styles.nearMeta}>
          <Text variant="caption" tone="secondary">{formatDistance(item.distance_km)}</Text>
          <StatusBadge status={item.status} />
          <Text variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>{placeLabel(item)}</Text>
        </View>
      </View>
      <IconButton icon={MapPin} size={36} accessibilityLabel={`Show ${item.title} on the map`} onPress={onShow} />
    </Pressable>
  );
}

function clusterSize(count: number): number {
  return Math.min(64, 34 + Math.log10(Math.max(1, count)) * 12);
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: 0, right: 0, top: 0, gap: space.sm },
  search: { marginHorizontal: space.lg, borderRadius: radius.pill },
  results: { marginTop: space.sm, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  resultNote: { padding: space.md },
  result: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.md, paddingVertical: space.sm },
  count: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
  cluster: { borderRadius: 999, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  point: { width: 30, height: 30, borderRadius: 15, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  fab: { position: 'absolute', right: space.lg },
  fabButton: { width: 52, height: 52, borderRadius: 26, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  me: { width: 18, height: 18, borderRadius: 9, borderWidth: 3 },
  near: { position: 'absolute', left: space.md, right: space.md, bottom: space.md, paddingTop: space.md, gap: space.sm, borderRadius: radius.sheet, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  nearHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg, paddingRight: space.sm },
  nearRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingLeft: space.lg, paddingRight: space.sm, paddingVertical: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  nearMeta: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  nearEmpty: { alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.xl },
  sheet: { position: 'absolute', left: space.md, right: space.md, bottom: space.md, padding: space.lg, gap: space.md, borderRadius: radius.sheet, borderWidth: StyleSheet.hairlineWidth },
  sheetLoading: { height: 120, alignItems: 'center', justifyContent: 'center' },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  sheetFacts: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
});
