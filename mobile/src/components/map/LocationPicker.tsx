import { Camera, Map, type CameraRef, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { MapPin } from 'lucide-react-native';
import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View, type NativeSyntheticEvent } from 'react-native';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Text } from '~/components/ui/Text';
import { INDIA_CENTER } from '~/lib/config';
import { radius } from '~/lib/theme';
import { mapStyle, prepareMapRequests } from './mapStyle';

export interface LocationPickerHandle {
  moveTo: (lat: number, lng: number, zoom?: number) => void;
}

/**
 * Drag the map under a fixed pin to set the exact spot. Reports the centre when
 * the person stops moving the map.
 */
export const LocationPicker = forwardRef<LocationPickerHandle, {
  initial: { latitude: number; longitude: number } | null;
  onChange: (lat: number, lng: number) => void;
  onTouch?: (active: boolean) => void;
  height?: number;
}>(function LocationPicker({ initial, onChange, onTouch, height = 260 }, ref) {
  const { scheme, colors } = useTheme();
  prepareMapRequests();
  const camera = useRef<CameraRef>(null);
  const style = useMemo(() => mapStyle(scheme, colors), [scheme, colors]);
  const start = useRef(initial ?? INDIA_CENTER);
  const startZoom = useRef(initial ? 17 : 4.2);

  useImperativeHandle(ref, () => ({
    moveTo: (lat, lng, zoom = 17) => camera.current?.flyTo({ center: [lng, lat], zoom, duration: 900 }),
  }));

  function onRegionDidChange(e: NativeSyntheticEvent<ViewStateChangeEvent>) {
    if (!e.nativeEvent.userInteraction) return;
    const [lng, lat] = e.nativeEvent.center;
    onChange(lat, lng);
  }

  return (
    <View
      style={[styles.wrap, { height, borderColor: colors.border, backgroundColor: colors.input }]}
      onTouchStart={() => onTouch?.(true)}
      onTouchEnd={() => onTouch?.(false)}
      onTouchCancel={() => onTouch?.(false)}
    >
      {Platform.OS === 'web' ? (
        <View style={styles.webNote}><Text variant="small" tone="muted">The map picker runs on Android.</Text></View>
      ) : (
        <Map
          style={StyleSheet.absoluteFill}
          mapStyle={style}
          logo={false}
          compass={false}
          touchPitch={false}
          touchRotate={false}
          attributionPosition={{ bottom: 6, left: 6 }}
          onRegionDidChange={onRegionDidChange}
          accessible
          accessibilityLabel="Map. Drag to move the pin to the exact spot."
        >
          <Camera ref={camera} initialViewState={{ center: [start.current.longitude, start.current.latitude], zoom: startZoom.current }} minZoom={3} maxZoom={19} />
        </Map>
      )}
      <View pointerEvents="none" style={styles.pinWrap}>
        <MapPin size={40} color={colors.surface} fill={colors.accent} strokeWidth={1.6} />
        <View style={[styles.pinShadow, { backgroundColor: colors.text }]} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  pinWrap: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingBottom: 40 },
  pinShadow: { width: 10, height: 4, borderRadius: 5, opacity: 0.25, marginTop: -2 },
  webNote: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
