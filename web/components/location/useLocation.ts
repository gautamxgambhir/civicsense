'use client';

import { useCallback, useEffect, useState } from 'react';

export interface UserPoint {
  lat: number;
  lng: number;
  label: string;
  source: 'gps' | 'manual';
  accuracyM?: number;
}

const KEY = 'civicsense:area';

/** Viewer's area for "near you". Stored only on this device, rounded to ~1 km. */
export function useViewerArea() {
  const [point, setPoint] = useState<UserPoint | null>(null);
  const [status, setStatus] = useState<'idle' | 'locating' | 'denied' | 'unavailable' | 'ready'>('idle');

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        setPoint(JSON.parse(raw));
        setStatus('ready');
      }
    } catch {
      /* ignore */
    }
  }, []);

  const save = useCallback((p: UserPoint) => {
    const rounded = { ...p, lat: Math.round(p.lat * 100) / 100, lng: Math.round(p.lng * 100) / 100 };
    setPoint(rounded);
    setStatus('ready');
    try {
      localStorage.setItem(KEY, JSON.stringify(rounded));
    } catch {
      /* ignore */
    }
  }, []);

  const locate = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setStatus('unavailable');
      return;
    }
    setStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => save({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'Your current area', source: 'gps', accuracyM: Math.round(pos.coords.accuracy) }),
      (err) => setStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 5 * 60 * 1000 }
    );
  }, [save]);

  return { point, status, locate, setManual: save };
}

/** Precise one-shot position for pinning a report. Rejects with a readable message. */
export function getPrecisePosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Your browser does not support location. Search for the place or drop a pin instead.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, (err) => {
      reject(new Error(
        err.code === err.PERMISSION_DENIED
          ? 'Location permission was denied. Search for the place or drop a pin on the map instead.'
          : 'Could not get your location. Search for the place or drop a pin on the map instead.'
      ));
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}
