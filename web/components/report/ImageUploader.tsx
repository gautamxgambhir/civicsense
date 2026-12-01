'use client';

import { useRef, useState } from 'react';
import { Camera, ImagePlus, RotateCcw, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { getSupabase } from '@/lib/supabase/browser';
import { MEDIA_BUCKET } from '@/lib/env';
import { processImage, ImageProcessingError } from '@/lib/images';
import { MAX_IMAGES } from '@/lib/validation/report';
import { Spinner } from '@/components/ui/primitives';
import { cn } from '@/lib/format';

export interface UploadedImage {
  localId: string;
  previewUrl: string;
  status: 'processing' | 'uploading' | 'done' | 'error';
  error?: string;
  path?: string;
  mimeType?: 'image/jpeg' | 'image/webp';
  sizeBytes?: number;
  width?: number;
  height?: number;
  blurDataUrl?: string;
  file?: File;
}

/**
 * Photos are processed on-device (resized, EXIF/GPS stripped), then uploaded
 * straight to the private storage bucket under evidence/{userId}/. Storage RLS
 * only allows writing into the user's own folder.
 */
export function ImageUploader({ userId, images, onChange, prefix, max = MAX_IMAGES }: {
  userId: string; images: UploadedImage[]; onChange: (fn: (prev: UploadedImage[]) => UploadedImage[]) => void; /** storage folder; defaults to evidence/{userId} */ prefix?: string; max?: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const update = (localId: string, patch: Partial<UploadedImage>) =>
    onChange((prev) => prev.map((i) => (i.localId === localId ? { ...i, ...patch } : i)));

  async function upload(localId: string, file: File) {
    update(localId, { status: 'processing', error: undefined });
    try {
      const processed = await processImage(file);
      update(localId, { status: 'uploading', previewUrl: URL.createObjectURL(processed.blob) });
      const path = `${prefix ?? `evidence/${userId}`}/${crypto.randomUUID()}.jpg`;
      const { error } = await getSupabase().storage.from(MEDIA_BUCKET).upload(path, processed.blob, { contentType: processed.mimeType, upsert: false, cacheControl: '3600' });
      if (error) throw error;
      update(localId, { status: 'done', path, mimeType: processed.mimeType, sizeBytes: processed.blob.size, width: processed.width, height: processed.height, blurDataUrl: processed.blurDataUrl });
    } catch (err) {
      const message = err instanceof ImageProcessingError ? err.message
        : /mime|type/i.test((err as Error).message) ? 'This file type is not allowed.'
          : /size|large/i.test((err as Error).message) ? 'This photo is too large.'
            : 'Upload failed. Check your connection and retry.';
      update(localId, { status: 'error', error: message });
    }
  }

  function addFiles(files: FileList | File[]) {
    const list = Array.from(files);
    const room = max - images.length;
    if (room <= 0) {
      toast.error(`You can attach up to ${max} photos.`);
      return;
    }
    if (list.length > room) toast.error(`Only the first ${room} photo(s) were added (max ${max}).`);
    const added = list.slice(0, room).map((file) => ({ localId: crypto.randomUUID(), previewUrl: URL.createObjectURL(file), status: 'processing' as const, file }));
    onChange((prev) => [...prev, ...added]);
    added.forEach((a) => upload(a.localId, a.file));
  }

  async function remove(img: UploadedImage) {
    onChange((prev) => prev.filter((i) => i.localId !== img.localId));
    if (img.path) {
      // Not yet attached to a report: storage policy allows deleting own unattached uploads
      await getSupabase().storage.from(MEDIA_BUCKET).remove([img.path]).catch(() => undefined);
    }
  }

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
        className={cn('grid grid-cols-3 sm:grid-cols-5 gap-2', dragOver && 'ring-2 ring-civic-400 rounded-md')}
      >
        {images.map((img) => (
          <div key={img.localId} className="relative aspect-square rounded-md overflow-hidden bg-base-700 border border-border-default">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img.previewUrl} alt="Selected evidence" className={cn('w-full h-full object-cover', img.status !== 'done' && 'opacity-50')} />
            {(img.status === 'processing' || img.status === 'uploading') && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-[10px] text-white bg-black/40">
                <Spinner /> {img.status === 'processing' ? 'Preparing' : 'Uploading'}
              </div>
            )}
            {img.status === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-1 bg-red-950/70 text-[10px] text-center text-red-700 dark:text-red-200">
                {img.error}
                {img.file && <button type="button" onClick={() => upload(img.localId, img.file!)} className="inline-flex items-center gap-1 underline"><RotateCcw className="w-3 h-3" />Retry</button>}
              </div>
            )}
            <button type="button" onClick={() => remove(img)} className="absolute top-1 right-1 p-1 rounded bg-black/60 text-white/90 hover:text-red-300" aria-label="Remove photo">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
        {images.length < max && (
          <>
            <button type="button" onClick={() => input.current?.click()} className="aspect-square rounded-md border border-dashed border-border-strong bg-base-850 hover:border-civic-400 hover:bg-base-750 flex flex-col items-center justify-center gap-1 text-xs text-text-muted hover:text-text-primary">
              <ImagePlus className="w-5 h-5" aria-hidden /> Add photos
            </button>
            <button type="button" onClick={() => camera.current?.click()} className="sm:hidden aspect-square rounded border border-dashed border-border-strong flex flex-col items-center justify-center gap-1 text-xs text-text-muted">
              <Camera className="w-5 h-5" aria-hidden /> Camera
            </button>
          </>
        )}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ''; }} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ''; }} />
      <p className="text-xs text-text-muted mt-2">JPG, PNG or WebP · up to {max} photos. Location data inside photos is removed before upload. Avoid faces and number plates.</p>
    </div>
  );
}
