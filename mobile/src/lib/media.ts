import { File, Paths, Directory, UploadType } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { randomUUID } from 'expo-crypto';
import { MAX_IMAGE_BYTES } from '@/lib/validation/report';
import { MEDIA_BUCKET, SUPABASE_ANON_KEY, SUPABASE_URL } from './config';
import { accessToken } from './supabase';

const MAX_EDGE = 2048;
/** The website's proxy runs on Vercel, which caps request bodies at about 4.5 MB. */
const UPLOAD_LIMIT = Math.min(MAX_IMAGE_BYTES, 4 * 1024 * 1024);

export interface ProcessedPhoto {
  uri: string;
  width: number;
  height: number;
  sizeBytes: number;
  /** ~24px wide JPEG preview. Feeds show it blurred until someone chooses to see the photo. */
  blurDataUrl: string;
}

export class PhotoError extends Error {}

/**
 * Re-encodes a photo on the device before upload: the longer edge is capped at
 * 2048px and it is saved as a fresh JPEG. Re-encoding writes no EXIF block, so
 * the camera's GPS position and device details never leave the phone.
 */
export async function processPhoto(sourceUri: string): Promise<ProcessedPhoto> {
  let rendered;
  try {
    // Decoding straight to the size limit keeps a 50 MP photo from filling a budget phone's memory.
    rendered = await ImageManipulator.manipulate(sourceUri, { maxWidth: MAX_EDGE, maxHeight: MAX_EDGE }).renderAsync();
    const scale = MAX_EDGE / Math.max(rendered.width, rendered.height);
    if (scale < 1) {
      rendered = await ImageManipulator.manipulate(sourceUri, { maxWidth: MAX_EDGE, maxHeight: MAX_EDGE })
        .resize({ width: Math.round(rendered.width * scale), height: Math.round(rendered.height * scale) })
        .renderAsync();
    }
  } catch {
    throw new PhotoError('This photo could not be read. Try another one.');
  }

  let quality = 0.82;
  let saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: quality });
  let size = new File(saved.uri).size;
  while (size > UPLOAD_LIMIT && quality > 0.4) {
    quality -= 0.14;
    saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: quality });
    size = new File(saved.uri).size;
  }
  if (size > UPLOAD_LIMIT) throw new PhotoError('This photo is too large even after compression.');

  const tiny = await ImageManipulator.manipulate(saved.uri).resize({ width: 24 }).renderAsync();
  const preview = await tiny.saveAsync({ format: SaveFormat.JPEG, compress: 0.5, base64: true });
  const blurDataUrl = preview.base64 && preview.base64.length < 4000 ? `data:image/jpeg;base64,${preview.base64}` : '';

  return { uri: saved.uri, width: saved.width, height: saved.height, sizeBytes: size, blurDataUrl };
}

/** Drafts keep their photos in the app's documents folder so the system cannot clear them. */
const draftDir = () => new Directory(Paths.document, 'report-draft');

export function keepForDraft(uri: string): string {
  const dir = draftDir();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const dest = new File(dir, `${randomUUID()}.jpg`);
  new File(uri).copySync(dest);
  return dest.uri;
}

export function discardDraftPhotos(keep: string[] = []): void {
  const dir = draftDir();
  if (!dir.exists) return;
  for (const entry of dir.list()) {
    if (entry instanceof File && !keep.includes(entry.uri)) {
      try {
        entry.delete();
      } catch {
        // already gone
      }
    }
  }
}

export function deleteLocalFile(uri: string): void {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // not ours or already gone
  }
}

export function localFileExists(uri: string): boolean {
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

/** Where a citizen's evidence goes: storage RLS only allows writing into their own folder. */
export function evidencePath(userId: string): string {
  return `evidence/${userId}/${randomUUID()}.jpg`;
}

export class UploadError extends Error {
  constructor(message: string, public retryable = true) {
    super(message);
  }
}

/**
 * Uploads a processed photo to the private evidence bucket, reporting progress
 * (0..1). The request goes through the website's Supabase proxy with the user's
 * token, so storage policies apply exactly as they do on the website.
 */
export async function uploadPhoto(localUri: string, path: string, onProgress?: (fraction: number) => void): Promise<void> {
  const token = await accessToken();
  if (!token) throw new UploadError('Sign in again to upload photos.', false);
  let result;
  try {
    result = await new File(localUri).upload(`${SUPABASE_URL}/storage/v1/object/${MEDIA_BUCKET}/${path}`, {
      httpMethod: 'POST',
      uploadType: UploadType.BINARY_CONTENT,
      mimeType: 'image/jpeg',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_ANON_KEY,
        'content-type': 'image/jpeg',
        'cache-control': 'max-age=3600',
        'x-upsert': 'false',
      },
      onProgress: ({ bytesSent, totalBytes }) => {
        if (onProgress && totalBytes > 0) onProgress(Math.min(1, bytesSent / totalBytes));
      },
    });
  } catch {
    throw new UploadError('Upload failed. Check your connection and retry.');
  }
  if (result.status >= 200 && result.status < 300) return;
  if (result.status === 409) return; // already uploaded by an earlier attempt
  if (result.status === 401 || result.status === 403) throw new UploadError('Your session expired. Sign in again to upload photos.', false);
  if (result.status === 413) throw new UploadError('This photo is too large.', false);
  throw new UploadError('Upload failed. Check your connection and retry.');
}
