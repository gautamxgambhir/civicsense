import { Camera, Map, Marker, type CameraRef, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowRight, LocateFixed, MapPinned, X } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { placeLabel, timeAgo } from '@/lib/format-core';
import { mapStyle, prepareMapRequests } from '~/components/map/mapStyle';
import { useCategories } from '~/components/providers/useCategories';
import { useTheme } from '~/components/providers/ThemeProvider';
import { SeverityTag, StatusBadge } from '~/components/ui/Badges';
import { Button, IconButton } from '~/components/ui/Button';
import { CategoryIcon, CategoryTile } from '~/components/ui/CategoryIcon';
import { Pill, PillRow } from '~/components/ui/Pill';
import { EmptyState } from '~/components/ui/States';
import { Text } from '~/components/ui/Text';
import { useToast } from '~/components/ui/Toast';
import { INDIA_CENTER, inIndia } from '~/lib/config';
import { fetchMapReports, fetchReportCard, type MapPoint } from '~/lib/data';
import { getApproximatePosition, getCurrentFix } from '~/lib/location';
import { keys } from '~/lib/query';
import { radius, space, statusTone } from '~/lib/theme';

const STATUS_FILTERS = [
  { value: '', label: 'Any status' },
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'resolved', label: 'Resolved' },
];

interface View_ { minLat: number; minLng: number; maxLat: number; maxLng: number; zoom: number }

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

  const onRegion = useCallback((e: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    const { bounds, zoom } = e.nativeEvent;
    const [west, south, east, north] = bounds;
    setView({ minLat: south, minLng: west, maxLat: north, maxLng: east, zoom });
  }, []);

  async function locate() {
    setLocating(true);
    try {
      const fix = await getCurrentFix();
      camera.current?.flyTo({ center: [fix.longitude, fix.latitude], zoom: 14, duration: 900 });
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLocating(false);
    }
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
    <View style={{ flex: 1, backgroundColor: colors.page }}>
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
        onPress={() => setSelected(null)}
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
            <Marker key={p.id} id={p.id} lngLat={[p.longitude, p.latitude]} anchor="center" onPress={() => setSelected(p.id)}>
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
      </Map>

      <View style={[styles.top, { paddingTop: insets.top + space.sm }]} pointerEvents="box-none">
        <View style={[styles.titleRow, { backgroundColor: colors.surface, borderColor: colors.border, boxShadow: colors.shadowPop }]}>
          <MapPinned size={18} color={colors.accent} strokeWidth={2} />
          <Text variant="bodyStrong" style={{ flex: 1 }}>Explore reports</Text>
          {points.isFetching ? <ActivityIndicator size="small" color={colors.accent} /> : null}
          {points.data ? <Text variant="caption" tone="muted">{points.data.reduce((n, p) => n + (p.kind === 'cluster' ? p.count : 1), 0)} in view</Text> : null}
        </View>
        <PillRow>
          <Pill label="All categories" selected={!category} onPress={() => setCategory(null)} />
          {categories.map((c) => (
            <Pill key={c.slug} label={c.name} selected={category === c.slug} onPress={() => setCategory(category === c.slug ? null : c.slug)}
              leading={<CategoryIcon icon={c.icon} size={15} color={category === c.slug ? colors.onChipOn : colors.textMuted} />} />
          ))}
        </PillRow>
        <PillRow>
          {STATUS_FILTERS.map((s) => <Pill key={s.value} label={s.label} selected={status === s.value} onPress={() => setStatus(s.value)} variant="sort" />)}
        </PillRow>
      </View>

      <View style={[styles.fab, { bottom: (selected ? 188 : 24) }]}>
        <Pressable onPress={locate} accessibilityRole="button" accessibilityLabel="Show my location"
          style={({ pressed }) => [styles.fabButton, { backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.border, boxShadow: colors.shadowPop }]}>
          {locating ? <ActivityIndicator color={colors.accent} /> : <LocateFixed size={22} color={colors.accent} strokeWidth={2.1} />}
        </Pressable>
      </View>

      {selected ? (
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border, boxShadow: colors.shadowPop }]}>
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
        </View>
      ) : null}
    </View>
  );
}

function clusterSize(count: number): number {
  return Math.min(64, 34 + Math.log10(Math.max(1, count)) * 12);
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: 0, right: 0, top: 0, gap: space.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.lg, height: 48, paddingHorizontal: space.lg, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
  cluster: { borderRadius: 999, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  point: { width: 30, height: 30, borderRadius: 15, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  fab: { position: 'absolute', right: space.lg },
  fabButton: { width: 52, height: 52, borderRadius: 26, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  sheet: { position: 'absolute', left: space.md, right: space.md, bottom: space.md, padding: space.lg, gap: space.md, borderRadius: radius.sheet, borderWidth: StyleSheet.hairlineWidth },
  sheetLoading: { height: 120, alignItems: 'center', justifyContent: 'center' },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  sheetFacts: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
});
