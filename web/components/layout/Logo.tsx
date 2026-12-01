import Link from 'next/link';

/**
 * CivicSense mark (map pin over a city skyline) plus wordmark.
 * The mark is a transparent PNG used as a CSS mask, so it takes the theme's
 * accent colour in both light and dark mode.
 */
export function Logo({ alwaysShowName = false }: { alwaysShowName?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2 flex-shrink-0" aria-label="CivicSense home">
      <span
        aria-hidden
        className="block w-8 h-8 flex-shrink-0 bg-civic-400"
        style={{
          WebkitMaskImage: 'url(/brand/civicsense-mark.png)', maskImage: 'url(/brand/civicsense-mark.png)',
          WebkitMaskSize: 'contain', maskSize: 'contain',
          WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
          WebkitMaskPosition: 'center', maskPosition: 'center',
        }}
      />
      <span className={`font-semibold text-[15px] tracking-tight ${alwaysShowName ? 'block' : 'hidden sm:block'}`}>CivicSense</span>
    </Link>
  );
}
