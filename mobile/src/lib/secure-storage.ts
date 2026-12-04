import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Supabase session storage backed by the Android Keystore (expo-secure-store).
 * A session is a few kilobytes of JSON, more than one secure entry is meant to
 * hold, so values are split into chunks with a count entry alongside.
 */
const CHUNK = 1800;
const safe = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');

async function getItem(key: string): Promise<string | null> {
  const k = safe(key);
  const count = await SecureStore.getItemAsync(`${k}.n`);
  if (count === null) return SecureStore.getItemAsync(k);
  const n = Number(count);
  if (!Number.isInteger(n) || n < 0 || n > 64) return null;
  const parts = await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.getItemAsync(`${k}.${i}`)));
  if (parts.some((p) => p === null)) return null;
  return parts.join('');
}

async function removeItem(key: string): Promise<void> {
  const k = safe(key);
  const count = Number((await SecureStore.getItemAsync(`${k}.n`)) ?? '0');
  const n = Number.isInteger(count) && count > 0 && count <= 64 ? count : 0;
  await Promise.all([
    SecureStore.deleteItemAsync(k),
    SecureStore.deleteItemAsync(`${k}.n`),
    ...Array.from({ length: n }, (_, i) => SecureStore.deleteItemAsync(`${k}.${i}`)),
  ]);
}

async function setItem(key: string, value: string): Promise<void> {
  const k = safe(key);
  await removeItem(key);
  const n = Math.max(1, Math.ceil(value.length / CHUNK));
  for (let i = 0; i < n; i++) {
    await SecureStore.setItemAsync(`${k}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK));
  }
  await SecureStore.setItemAsync(`${k}.n`, String(n));
}

/** On web (used only for previewing screens) the browser's storage stands in. */
const webStorage = {
  getItem: async (key: string) => globalThis.localStorage?.getItem(key) ?? null,
  setItem: async (key: string, value: string) => globalThis.localStorage?.setItem(key, value),
  removeItem: async (key: string) => globalThis.localStorage?.removeItem(key),
};

export const secureStorage = Platform.OS === 'web' ? webStorage : { getItem, setItem, removeItem };
