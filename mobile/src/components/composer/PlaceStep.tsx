import { LocateFixed, MapPin, Search, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { LocationPicker, type LocationPickerHandle } from '~/components/map/LocationPicker';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Button, IconButton } from '~/components/ui/Button';
import { TextField } from '~/components/ui/Field';
import { Notice } from '~/components/ui/Surface';
import { Text } from '~/components/ui/Text';
import { searchPlaces, type Place } from '~/lib/data';
import { friendlyError } from '~/lib/errors';
import { getCurrentFix, LocationError, openAppSettings } from '~/lib/location';
import { radius, space } from '~/lib/theme';
import type { Composer } from './useComposer';

/** Step 2: where exactly. GPS first, then search or drag the map to the precise spot. */
export function PlaceStep({ c, error, onMapTouch }: { c: Composer; error?: string | null; onMapTouch: (active: boolean) => void }) {
  const { colors } = useTheme();
  const picker = useRef<LocationPickerHandle>(null);
  const [locating, setLocating] = useState(false);
  const [gpsProblem, setGpsProblem] = useState<LocationError | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const autoTried = useRef(false);

  async function useGps() {
    setLocating(true);
    setGpsProblem(null);
    try {
      const fix = await getCurrentFix();
      c.setLocation({ latitude: fix.latitude, longitude: fix.longitude, source: 'gps', accuracyM: fix.accuracyM ? Math.round(fix.accuracyM) : undefined });
      picker.current?.moveTo(fix.latitude, fix.longitude);
    } catch (err) {
      setGpsProblem(err instanceof LocationError ? err : new LocationError('Could not find your location.', 'unknown'));
    } finally {
      setLocating(false);
    }
  }

  // The first time someone reaches this step, try GPS for them.
  useEffect(() => {
    if (autoTried.current || c.location) return;
    autoTried.current = true;
    void useGps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Place search, after a short pause in typing.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setResults([]);
      setSearchError(null);
      return;
    }
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const places = await searchPlaces(q, c.location ? { lat: c.location.latitude, lng: c.location.longitude } : null);
        setResults(places.slice(0, 6));
        setSearchError(places.length ? null : 'No places found. Try a nearby landmark or area name.');
      } catch (err) {
        setSearchError(friendlyError(err, 'Search is unavailable right now. Drag the map instead.'));
      } finally {
        setSearching(false);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [query, c.location]);

  function pick(p: Place) {
    c.setLocation({ latitude: p.latitude, longitude: p.longitude, source: 'search' });
    picker.current?.moveTo(p.latitude, p.longitude);
    setQuery('');
    setResults([]);
  }

  const loc = c.location;
  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: 6 }}>
        <Text variant="title" accessibilityRole="header">Where is it?</Text>
        <Text variant="body" tone="secondary">Put the pin on the exact spot, so the crew can find it.</Text>
      </View>

      <Button label={locating ? 'Finding you' : 'Use my current location'} icon={LocateFixed} variant={loc?.source === 'gps' ? 'secondary' : 'primary'} loading={locating} onPress={useGps} fullWidth />

      {gpsProblem ? (
        <Notice tone="warning" title="Location not available"
          action={gpsProblem.reason === 'blocked' ? <Button label="Open settings" size="sm" variant="secondary" onPress={openAppSettings} style={{ alignSelf: 'flex-start', marginTop: 4 }} /> : undefined}>
          {gpsProblem.message}
        </Notice>
      ) : null}

      <View style={{ gap: space.sm }}>
        <TextField
          label="Or search for the place"
          value={query}
          onChangeText={setQuery}
          placeholder="Area, street or landmark"
          returnKeyType="search"
          autoCorrect={false}
          right={searching ? <ActivityIndicator color={colors.accent} /> : query ? <IconButton icon={X} size={36} accessibilityLabel="Clear search" onPress={() => setQuery('')} /> : <Search size={18} color={colors.textMuted} />}
        />
        {results.length > 0 ? (
          <View style={[styles.results, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityRole="list">
            {results.map((p, i) => (
              <Pressable key={`${p.latitude},${p.longitude},${i}`} onPress={() => pick(p)} accessibilityRole="button"
                style={({ pressed }) => [styles.result, { backgroundColor: pressed ? colors.pressed : 'transparent', borderTopColor: colors.borderSubtle, borderTopWidth: i ? StyleSheet.hairlineWidth : 0 }]}>
                <MapPin size={18} color={colors.textMuted} strokeWidth={2} />
                <Text variant="small" style={{ flex: 1 }} numberOfLines={2}>{p.displayName}</Text>
              </Pressable>
            ))}
          </View>
        ) : searchError ? <Text variant="small" tone="muted">{searchError}</Text> : null}
      </View>

      <View style={{ gap: space.sm }}>
        <LocationPicker
          ref={picker}
          initial={loc ? { latitude: loc.latitude, longitude: loc.longitude } : null}
          onChange={(lat, lng) => c.setLocation({ latitude: lat, longitude: lng, source: 'map' })}
          onTouch={onMapTouch}
        />
        <Text variant="small" tone="muted">
          {loc
            ? `Pin at ${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}${loc.accuracyM ? `. GPS accurate to about ${loc.accuracyM} m` : ''}. Drag the map to adjust.`
            : 'Drag the map to put the pin on the spot.'}
        </Text>
        {loc?.accuracyM && loc.accuracyM > 150 ? <Notice tone="info">Your location is approximate. Drag the map so the pin sits on the exact spot.</Notice> : null}
        {error ? <Notice tone="danger">{error}</Notice> : c.placeError ? <Notice tone="warning">{c.placeError}</Notice> : null}
      </View>

      {loc ? (
        <View style={{ gap: space.lg }}>
          <TextField label="Address" value={c.address} onChangeText={c.setAddress} maxLength={400} placeholder="Street and area"
            hint={c.place ? [c.place.locality, c.place.city, c.place.state].filter(Boolean).join(', ') : undefined} />
          <TextField label="Nearest landmark" value={c.landmark} onChangeText={c.setLandmark} maxLength={200} placeholder="e.g. opposite City Hospital gate"
            hint="A shop, school or bus stop helps crews find it" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  results: { borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  result: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.md, paddingVertical: space.sm },
});
