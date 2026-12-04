import * as Location from 'expo-location';
import { Linking } from 'react-native';

export type LocationAccess = 'granted' | 'denied' | 'blocked';

/** Asks for foreground location once; "blocked" means Android will not show the prompt again. */
export async function requestLocationAccess(): Promise<LocationAccess> {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted) return 'granted';
  if (!current.canAskAgain) return 'blocked';
  const asked = await Location.requestForegroundPermissionsAsync();
  if (asked.granted) return 'granted';
  return asked.canAskAgain ? 'denied' : 'blocked';
}

export async function hasLocationAccess(): Promise<boolean> {
  const current = await Location.getForegroundPermissionsAsync();
  return current.granted;
}

export interface Fix {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
}

export class LocationError extends Error {
  constructor(message: string, public reason: 'denied' | 'blocked' | 'off' | 'timeout' | 'unknown') {
    super(message);
  }
}

/**
 * A precise fix for placing a report. Uses a recent cached fix when it is good
 * enough, otherwise asks the GPS (and lets Android offer to switch location on).
 */
export async function getCurrentFix(): Promise<Fix> {
  const access = await requestLocationAccess();
  if (access === 'blocked') throw new LocationError('Location is turned off for CivicSense. Allow it in Settings, or set the place by searching or on the map.', 'blocked');
  if (access === 'denied') throw new LocationError('Location permission was not given. You can still search for the place or set it on the map.', 'denied');

  const last = await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 60 }).catch(() => null);
  if (last) return { latitude: last.coords.latitude, longitude: last.coords.longitude, accuracyM: last.coords.accuracy ?? null };

  try {
    const fix = await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: true }),
      20_000,
    );
    return { latitude: fix.coords.latitude, longitude: fix.coords.longitude, accuracyM: fix.coords.accuracy ?? null };
  } catch (err) {
    if ((err as Error).message === 'timeout') throw new LocationError('Could not get a GPS fix in time. Try again outdoors, or set the place on the map.', 'timeout');
    const enabled = await Location.hasServicesEnabledAsync().catch(() => true);
    if (!enabled) throw new LocationError('Location services are off. Turn them on, or set the place on the map.', 'off');
    throw new LocationError('Could not find your location. Set the place by searching or on the map.', 'unknown');
  }
}

/** A quick, approximate position for "near you" lists. Never prompts. */
export async function getApproximatePosition(): Promise<Fix | null> {
  if (!(await hasLocationAccess())) return null;
  const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 }).catch(() => null);
  if (last) return { latitude: last.coords.latitude, longitude: last.coords.longitude, accuracyM: last.coords.accuracy ?? null };
  const fix = await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 12_000).catch(() => null);
  return fix ? { latitude: fix.coords.latitude, longitude: fix.coords.longitude, accuracyM: fix.coords.accuracy ?? null } : null;
}

export function openAppSettings(): void {
  void Linking.openSettings();
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}
