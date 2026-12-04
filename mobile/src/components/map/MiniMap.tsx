import { Camera, Map, Marker } from '@maplibre/maplibre-react-native';
import { MapPin, Navigation } from 'lucide-react-native';
import { useMemo } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Button } from '~/components/ui/Button';
import { radius, space } from '~/lib/theme';
import { mapStyle, prepareMapRequests } from './mapStyle';

/** A still map of where the report is, with a way to get directions. */
export function MiniMap({ latitude, longitude, label, height = 168 }: { latitude: number; longitude: number; label: string; height?: number }) {
  const { scheme, colors } = useTheme();
  prepareMapRequests();
  const style = useMemo(() => mapStyle(scheme, colors), [scheme, colors]);

  function directions() {
    const q = `${latitude},${longitude}`;
    void Linking.openURL(Platform.OS === 'android' ? `geo:${q}?q=${q}(${encodeURIComponent(label)})` : `https://www.google.com/maps/search/?api=1&query=${q}`);
  }

  return (
    <View style={[styles.wrap, { height, borderColor: colors.border, backgroundColor: colors.input }]}>
      {Platform.OS === 'web' ? null : (
        <Map
          style={StyleSheet.absoluteFill}
          mapStyle={style}
          dragPan={false}
          touchZoom={false}
          doubleTapZoom={false}
          touchRotate={false}
          touchPitch={false}
          logo={false}
          compass={false}
          attribution
          attributionPosition={{ bottom: 6, left: 6 }}
          accessible
          accessibilityLabel={`Map showing ${label}`}
        >
          <Camera initialViewState={{ center: [longitude, latitude], zoom: 15.5 }} />
          <Marker id="report" lngLat={[longitude, latitude]} anchor="bottom">
            <View style={styles.pin}>
              <MapPin size={34} color={colors.surface} fill={colors.accent} strokeWidth={1.6} />
            </View>
          </Marker>
        </Map>
      )}
      <View style={styles.action}>
        <Button label="Directions" icon={Navigation} size="sm" variant="secondary" onPress={directions} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  pin: { alignItems: 'center', justifyContent: 'center' },
  action: { position: 'absolute', right: space.sm, bottom: space.sm },
});
