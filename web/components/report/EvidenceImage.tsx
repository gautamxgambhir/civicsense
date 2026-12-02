'use client';

import { useState } from 'react';
import { Eye, EyeOff, ImageOff, Images, Loader2, Maximize2 } from 'lucide-react';
import { signMedia } from '@/lib/data/client';
import { cn } from '@/lib/format';

interface Props {
  path: string;
  blurDataUrl?: string | null;
  alt: string;
  /** Total evidence photos on the report, shown as a chip */
  count?: number;
  className?: string;
  aspect?: string;
  onExpand?: (url: string) => void;
}

/**
 * Privacy-first evidence photo. Until the viewer explicitly reveals it, only a
 * ~24px preview (generated at upload) is shown under a blur — the full image is
 * not even requested. Reveal fetches a short-lived signed URL (storage RLS
 * decides access) and fades the photo in. It can be re-blurred.
 */
export function EvidenceImage({ path, blurDataUrl, alt, count = 1, className, aspect = 'aspect-[16/9]', onExpand }: Props) {
  const [revealed, setRevealed] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  async function reveal() {
    setRevealed(true);
    if (url || loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const urls = await signMedia([path]);
      if (!urls[path]) throw new Error('missing');
      setUrl(urls[path]);
    } catch {
      setFailed(true);
      setRevealed(false);
    } finally {
      setLoading(false);
    }
  }

  const showPhoto = revealed && url && !failed;

  return (
    <div className={cn('relative overflow-hidden rounded-md bg-base-700 select-none', aspect, className)}>
      {/* Obscured preview layer */}
      {blurDataUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={blurDataUrl} alt="" aria-hidden className={cn('absolute inset-0 w-full h-full object-cover scale-110 blur-xl transition-opacity duration-500', showPhoto && loaded ? 'opacity-0' : 'opacity-100')} />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-gradient-to-br from-slate-500 to-slate-700" />
      )}

      {/* Real photo, requested only after reveal */}
      {showPhoto && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={alt}
          onLoad={() => setLoaded(true)}
          onError={() => {
            setFailed(true);
            setRevealed(false);
          }}
          className={cn('absolute inset-0 w-full h-full object-cover transition-[opacity,filter] duration-500', loaded ? 'opacity-100 blur-0' : 'opacity-0 blur-md')}
        />
      )}

      {!showPhoto || !loaded ? (
        <button
          type="button"
          onClick={reveal}
          disabled={loading}
          aria-pressed={false}
          aria-label={`Show evidence photo: ${alt}`}
          className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/30 hover:bg-black/20 text-white transition-colors focus-visible:ring-2 focus-visible:ring-civic-400 focus-visible:ring-inset"
        >
          {loading || (revealed && !loaded && !failed) ? (
            <Loader2 className="w-5 h-5 animate-spin" aria-hidden />
          ) : failed ? (
            <>
              <ImageOff className="w-5 h-5 text-white/80" aria-hidden />
              <span className="text-xs text-white/90">Photo unavailable. Tap to try again.</span>
            </>
          ) : (
            <>
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-sm border border-white/15 text-xs font-medium">
                <Eye className="w-3.5 h-3.5" aria-hidden /> Tap to view photo
              </span>
              <span className="text-[12px] text-white/80">Evidence is blurred until you choose to see it</span>
            </>
          )}
        </button>
      ) : (
        <div className="absolute top-2 right-2 flex gap-1.5">
          {onExpand && (
            <button type="button" onClick={() => onExpand(url!)} className="p-1.5 rounded-md bg-black/60 backdrop-blur-sm border border-white/15 text-white hover:bg-black/75" aria-label="View full size">
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button type="button" onClick={() => setRevealed(false)} aria-pressed className="p-1.5 rounded-md bg-black/60 backdrop-blur-sm border border-white/15 text-white hover:bg-black/75" aria-label="Blur photo again">
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {count > 1 && (
        <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 text-[12px] font-medium px-1.5 py-0.5 rounded-md bg-black/60 border border-white/15 text-white/90 pointer-events-none">
          <Images className="w-3 h-3" aria-hidden /> {count} photos
        </span>
      )}
    </div>
  );
}
