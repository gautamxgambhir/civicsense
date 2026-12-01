'use client';

import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES } from '@/lib/validation/report';

export interface ProcessedImage {
  blob: Blob;
  mimeType: 'image/jpeg' | 'image/webp';
  width: number;
  height: number;
  /** ~24px wide heavily-compressed preview. The feed shows this until the user taps to reveal. */
  blurDataUrl: string;
}

const MAX_EDGE = 2048;
const INPUT_LIMIT = 25 * 1024 * 1024;

export class ImageProcessingError extends Error {}

function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => loadViaImg(file));
  }
  return loadViaImg(file);
}

function loadViaImg(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImageProcessingError('This image could not be read. Try a JPG or PNG photo.'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new ImageProcessingError('Could not process image.'))), type, quality)
  );
}

/**
 * Re-encodes the photo in the browser. This resizes large photos and, because
 * the canvas never carries metadata, strips EXIF data including the camera's
 * GPS position and device details before anything is uploaded.
 */
export async function processImage(file: File): Promise<ProcessedImage> {
  const isHeic = /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type) && !isHeic) {
    throw new ImageProcessingError('Only JPG, PNG or WebP photos are supported.');
  }
  if (file.size > INPUT_LIMIT) throw new ImageProcessingError('This photo is larger than 25 MB.');

  const bitmap = await loadBitmap(file);
  const w0 = 'naturalWidth' in bitmap ? bitmap.naturalWidth : bitmap.width;
  const h0 = 'naturalHeight' in bitmap ? bitmap.naturalHeight : bitmap.height;
  if (!w0 || !h0) throw new ImageProcessingError('This image appears to be empty.');
  const scale = Math.min(1, MAX_EDGE / Math.max(w0, h0));
  const width = Math.round(w0 * scale);
  const height = Math.round(h0 * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageProcessingError('Your browser cannot process images.');
  ctx.drawImage(bitmap as CanvasImageSource, 0, 0, width, height);

  let quality = 0.85;
  let blob = await canvasToBlob(canvas, 'image/jpeg', quality);
  while (blob.size > MAX_IMAGE_BYTES && quality > 0.4) {
    quality -= 0.15;
    blob = await canvasToBlob(canvas, 'image/jpeg', quality);
  }
  if (blob.size > MAX_IMAGE_BYTES) throw new ImageProcessingError('Photo is still too large after compression.');

  const tiny = document.createElement('canvas');
  const tw = 24;
  const th = Math.max(1, Math.round((height / width) * tw));
  tiny.width = tw;
  tiny.height = th;
  tiny.getContext('2d')?.drawImage(canvas, 0, 0, tw, th);
  const blurDataUrl = tiny.toDataURL('image/jpeg', 0.5);

  if ('close' in bitmap && typeof bitmap.close === 'function') bitmap.close();
  return { blob, mimeType: 'image/jpeg', width, height, blurDataUrl };
}
