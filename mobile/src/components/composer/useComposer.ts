import { useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_IMAGES } from '@/lib/validation/report';
import type { FieldSource, Severity, Urgency } from '@/lib/types';
import { useAuth } from '~/components/providers/AuthProvider';
import { inIndia } from '~/lib/config';
import {
  removeUpload, reverseGeocode, submitReport, type IntakeResult, type Place, type SubmitReportResult,
} from '~/lib/data';
import { clearDraft, loadDraft, saveDraft, type DraftLocation, type DraftPhoto } from '~/lib/draft';
import { ApiError, friendlyError, isNetworkError } from '~/lib/errors';
import { evidencePath, keepForDraft, localFileExists, PhotoError, processPhoto, uploadPhoto, UploadError } from '~/lib/media';

export type PhotoStatus = 'processing' | 'uploading' | 'done' | 'error';
export interface ComposerPhoto extends DraftPhoto {
  status: PhotoStatus;
  progress: number;
  error?: string;
  /** What to show while the photo is being prepared */
  previewUri: string;
}

type Sources = { category: FieldSource; severity: FieldSource; title: FieldSource };

/**
 * All state for writing a report. Saved on the phone as it changes; photos are
 * prepared and uploaded in the background the moment they are added.
 */
export function useComposer() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const [clientRequestId, setClientRequestId] = useState(() => randomUUID());
  const [photos, setPhotos] = useState<ComposerPhoto[]>([]);
  const [location, setLocationState] = useState<DraftLocation | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [address, setAddressState] = useState('');
  const [addressTouched, setAddressTouched] = useState(false);
  const [landmark, setLandmark] = useState('');
  const [description, setDescription] = useState('');
  const [title, setTitleState] = useState('');
  const [category, setCategoryState] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [severity, setSeverityState] = useState<Severity>('medium');
  const [urgency, setUrgency] = useState<Urgency>('routine');
  const [anonymous, setAnonymous] = useState(false);
  const [sources, setSources] = useState<Sources>({ category: 'user', severity: 'user', title: 'user' });
  const [intake, setIntake] = useState<IntakeResult | null>(null);
  // The photo list lives in a ref as well, so background uploads always see the latest list.
  const photosRef = useRef<ComposerPhoto[]>([]);
  const mutatePhotos = useCallback((fn: (prev: ComposerPhoto[]) => ComposerPhoto[]) => {
    photosRef.current = fn(photosRef.current);
    setPhotos(photosRef.current);
  }, []);
  const patchPhoto = useCallback((localId: string, patch: Partial<ComposerPhoto>) => {
    mutatePhotos((prev) => prev.map((p) => (p.localId === localId ? { ...p, ...patch } : p)));
  }, [mutatePhotos]);

  const upload = useCallback(async (localId: string) => {
    const photo = photosRef.current.find((p) => p.localId === localId);
    if (!photo || !user) return;
    const path = photo.path ?? evidencePath(user.id);
    patchPhoto(localId, { status: 'uploading', progress: 0, error: undefined, path });
    try {
      await uploadPhoto(photo.uri, path, (progress) => patchPhoto(localId, { progress }));
      patchPhoto(localId, { status: 'done', progress: 1, uploaded: true });
    } catch (err) {
      patchPhoto(localId, { status: 'error', error: err instanceof UploadError ? err.message : 'Upload failed. Retry.' });
    }
  }, [patchPhoto, user]);

  // Restore a saved draft once.
  useEffect(() => {
    if (!user || ready) return;
    let cancelled = false;
    loadDraft(user.id).then((d) => {
      if (cancelled) return;
      if (d) {
        setClientRequestId(d.clientRequestId);
        const kept = d.photos.filter((p) => localFileExists(p.uri));
        mutatePhotos(() => kept.map((p) => ({ ...p, previewUri: p.uri, status: p.uploaded ? 'done' : 'uploading', progress: p.uploaded ? 1 : 0 })));
        setLocationState(d.location);
        setAddressState(d.address);
        setAddressTouched(d.addressTouched);
        setLandmark(d.landmark);
        setDescription(d.description);
        setTitleState(d.title);
        setCategoryState(d.category);
        setSubcategory(d.subcategory);
        setSeverityState(d.severity);
        setUrgency(d.urgency);
        setAnonymous(d.anonymous);
        setSources(d.sources);
        setRestored(Boolean(d.photos.length || d.description || d.title || d.location));
        // Finish uploads that were interrupted.
        setTimeout(() => kept.filter((p) => !p.uploaded).forEach((p) => void upload(p.localId)), 0);
      }
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [user, ready, upload, mutatePhotos]);

  // Recover photos taken just before Android closed the app to free memory.
  useEffect(() => {
    if (!ready) return;
    ImagePicker.getPendingResultAsync()
      .then((result) => {
        if (result && 'assets' in result && !result.canceled && result.assets?.length) void addAssets(result.assets);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Save as the citizen works (photos only once prepared).
  useEffect(() => {
    if (!ready || !user) return;
    const t = setTimeout(() => {
      void saveDraft({
        clientRequestId, ownerId: user.id,
        photos: photos.filter((p) => p.status !== 'processing').map(({ localId, uri, width, height, sizeBytes, blurDataUrl, path, uploaded }) => ({ localId, uri, width, height, sizeBytes, blurDataUrl, path, uploaded })),
        location, address, addressTouched, landmark, description, title, category, subcategory, severity, urgency, anonymous, sources,
        updatedAt: new Date().toISOString(),
      });
    }, 500);
    return () => clearTimeout(t);
  }, [ready, user, clientRequestId, photos, location, address, addressTouched, landmark, description, title, category, subcategory, severity, urgency, anonymous, sources]);

  // Look up the address for the pin.
  useEffect(() => {
    if (!location) return;
    setPlaceError(inIndia(location.latitude, location.longitude) ? null : 'This place is outside India. CivicSense covers India only.');
    const t = setTimeout(async () => {
      try {
        const p = await reverseGeocode(location.latitude, location.longitude);
        setPlace(p);
        if (p) {
          if (!addressTouched) setAddressState(p.displayName.split(',').slice(0, 4).join(',').trim());
          if (p.countryCode && p.countryCode !== 'in') setPlaceError('This place is outside India. CivicSense covers India only.');
        }
      } catch (err) {
        setPlace(null);
        setPlaceError(isNetworkError(err) ? null : 'Address lookup failed. Type the address yourself.');
      }
    }, 700);
    return () => clearTimeout(t);
  }, [location, addressTouched]);

  async function addAssets(assets: ImagePicker.ImagePickerAsset[]) {
    const room = MAX_IMAGES - photosRef.current.length;
    const take = assets.slice(0, Math.max(0, room));
    const added: ComposerPhoto[] = take.map((a) => ({
      localId: randomUUID(), uri: '', previewUri: a.uri, width: a.width, height: a.height, sizeBytes: 0, blurDataUrl: '',
      status: 'processing', progress: 0,
    }));
    mutatePhotos((prev) => [...prev, ...added]);
    await Promise.all(take.map(async (asset, i) => {
      const localId = added[i].localId;
      try {
        const processed = await processPhoto(asset.uri);
        const uri = keepForDraft(processed.uri);
        patchPhoto(localId, { uri, previewUri: uri, width: processed.width, height: processed.height, sizeBytes: processed.sizeBytes, blurDataUrl: processed.blurDataUrl });
        await upload(localId);
      } catch (err) {
        patchPhoto(localId, { status: 'error', error: err instanceof PhotoError ? err.message : 'This photo could not be prepared.' });
      }
    }));
    return assets.length - take.length;
  }

  async function removePhoto(localId: string) {
    const photo = photosRef.current.find((p) => p.localId === localId);
    mutatePhotos((prev) => prev.filter((p) => p.localId !== localId));
    if (photo?.path && photo.uploaded) await removeUpload(photo.path).catch(() => undefined);
  }

  function retryPhoto(localId: string) {
    const photo = photosRef.current.find((p) => p.localId === localId);
    if (photo?.uri) void upload(localId);
  }

  const setLocation = (loc: DraftLocation) => setLocationState(loc);
  const setAddress = (v: string) => { setAddressState(v); setAddressTouched(true); };
  const setTitle = (v: string) => { setTitleState(v); setSources((s) => ({ ...s, title: s.title === 'user' ? 'user' : 'ai_edited' })); };
  const chooseCategory = (slug: string, source: FieldSource = 'user') => {
    setCategoryState(slug);
    setSubcategory('');
    setSources((s) => ({ ...s, category: source === 'user' && s.category !== 'user' ? 'ai_edited' : source }));
  };
  const chooseSeverity = (s: Severity, source: FieldSource = 'user') => {
    setSeverityState(s);
    setSources((x) => ({ ...x, severity: source === 'user' && x.severity !== 'user' ? 'ai_edited' : source }));
  };
  const acceptTitle = (t: string) => { setTitleState(t); setSources((s) => ({ ...s, title: 'ai_accepted' })); };

  const uploading = photos.some((p) => p.status === 'processing' || p.status === 'uploading');
  const failed = photos.some((p) => p.status === 'error');

  async function startOver() {
    for (const p of photosRef.current) if (p.path && p.uploaded) await removeUpload(p.path).catch(() => undefined);
    await clearDraft();
    setClientRequestId(randomUUID());
    mutatePhotos(() => []); setLocationState(null); setPlace(null); setPlaceError(null); setAddressState(''); setAddressTouched(false);
    setLandmark(''); setDescription(''); setTitleState(''); setCategoryState(''); setSubcategory(''); setSeverityState('medium');
    setUrgency('routine'); setAnonymous(false); setSources({ category: 'user', severity: 'user', title: 'user' }); setIntake(null); setRestored(false);
  }

  /**
   * Sends the report. The draft's id is the idempotency key, so pressing submit
   * again after a dropped connection can never create a second report.
   */
  async function submit(): Promise<SubmitReportResult> {
    if (!location) throw new Error('Set the location first.');
    const build = () => ({
      title: title.trim(), description: description.trim(), categorySlug: category, subcategorySlug: subcategory || null,
      severity, urgency, sources, isAnonymous: anonymous,
      location: { latitude: location.latitude, longitude: location.longitude, source: location.source, accuracyM: location.accuracyM, address: address.trim(), landmark: landmark.trim() },
      images: photosRef.current.filter((p) => p.status === 'done' && p.path).map((p) => ({
        path: p.path!, mimeType: 'image/jpeg' as const, sizeBytes: p.sizeBytes, width: p.width, height: p.height, blurDataUrl: p.blurDataUrl || undefined,
      })),
      analysisId: intake?.analysisId ?? null,
      acknowledgedDuplicateIds: (intake?.duplicates ?? []).filter((d) => (d.score ?? 0) >= 0.55).map((d) => d.id),
      clientRequestId,
    });
    let result: SubmitReportResult;
    try {
      result = await submitReport(build());
    } catch (err) {
      // Uploads from an old draft may have been cleaned up on the server: upload them again once.
      if (err instanceof ApiError && err.code === 'missing_upload') {
        for (const p of photosRef.current) {
          patchPhoto(p.localId, { path: undefined, uploaded: false });
          await upload(p.localId);
        }
        if (photosRef.current.some((p) => p.status !== 'done')) throw new Error('Some photos could not be uploaded again. Check your connection and retry.');
        result = await submitReport(build());
      } else {
        throw err;
      }
    }
    await clearDraft();
    void queryClient.invalidateQueries({ queryKey: ['feed'] });
    void queryClient.invalidateQueries({ queryKey: ['my-reports'] });
    return result;
  }

  return {
    ready, restored, photos, addAssets, removePhoto, retryPhoto, uploading, failed,
    location, setLocation, place, placeError, address, setAddress, landmark, setLandmark,
    description, setDescription, title, setTitle, acceptTitle, category, chooseCategory, subcategory, setSubcategory,
    severity, chooseSeverity, urgency, setUrgency, anonymous, setAnonymous, sources, intake, setIntake,
    startOver, submit,
  };
}

export type Composer = ReturnType<typeof useComposer>;
export { friendlyError };
