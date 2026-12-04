import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FieldSource, Severity, Urgency } from '@/lib/types';
import { discardDraftPhotos } from './media';

/**
 * The report being written is saved on the device as the citizen types, so a
 * dropped connection, a phone call or a closed app never loses it. Photos are
 * kept in the app's own folder; uploaded paths are remembered so they are not
 * uploaded twice. Cleared after a successful submit or on sign-out.
 */
const KEY = 'civicsense:report-draft:v1';

export interface DraftPhoto {
  localId: string;
  /** Processed JPEG in the app's documents folder */
  uri: string;
  width: number;
  height: number;
  sizeBytes: number;
  blurDataUrl: string;
  /** Storage path chosen for this photo (reused by every upload attempt, so retries are safe) */
  path?: string;
  /** true once the upload finished */
  uploaded?: boolean;
}

export interface DraftLocation {
  latitude: number;
  longitude: number;
  source: 'gps' | 'search' | 'manual' | 'map';
  accuracyM?: number;
}

export interface Draft {
  /** The idempotency key for this report: one per draft, reused by every submit attempt. */
  clientRequestId: string;
  ownerId: string;
  photos: DraftPhoto[];
  location: DraftLocation | null;
  address: string;
  addressTouched: boolean;
  landmark: string;
  description: string;
  title: string;
  category: string;
  subcategory: string;
  severity: Severity;
  urgency: Urgency;
  anonymous: boolean;
  sources: { category: FieldSource; severity: FieldSource; title: FieldSource };
  updatedAt: string;
}

export async function loadDraft(ownerId: string): Promise<Draft | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as Draft;
    if (draft.ownerId !== ownerId || !draft.clientRequestId) return null;
    return draft;
  } catch {
    return null;
  }
}

export async function saveDraft(draft: Draft): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify({ ...draft, updatedAt: new Date().toISOString() }));
  } catch {
    // Storage full or unavailable: the report still works, it just is not kept.
  }
}

export async function clearDraft(): Promise<void> {
  await AsyncStorage.removeItem(KEY).catch(() => undefined);
  discardDraftPhotos();
}

/** True when a draft has something worth offering to continue. */
export function draftHasContent(d: Draft | null): boolean {
  return Boolean(d && (d.photos.length || d.description.trim() || d.title.trim() || d.location));
}
