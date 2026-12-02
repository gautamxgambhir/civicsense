import Link from 'next/link';
import { cn } from '@/lib/format';

/**
 * The CivicSense mark (map pin over a city skyline) as a CSS mask, so it takes
 * the theme's accent colour in light and dark mode.
 */
export function BrandMark({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <span
      aria-hidden
      className={cn('block flex-shrink-0 bg-civic-400', className)}
      style={{
        WebkitMaskImage: 'url(/brand/civicsense-mark.png)', maskImage: 'url(/brand/civicsense-mark.png)',
        WebkitMaskSize: 'contain', maskSize: 'contain',
        WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
        WebkitMaskPosition: 'center', maskPosition: 'center',
        ...style,
      }}
    />
  );
}

/** Mark plus wordmark. */
export function Logo({ alwaysShowName = false }: { alwaysShowName?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 flex-shrink-0 rounded-md" aria-label="CivicSense home">
      <BrandMark className="w-[38px] h-[38px]" />
      <span className={cn('font-bold text-[20px] leading-none tracking-tight text-text-primary', alwaysShowName ? 'block' : 'hidden sm:block')}>
        CivicSense
      </span>
    </Link>
  );
}
