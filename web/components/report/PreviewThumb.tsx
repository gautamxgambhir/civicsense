import { Images } from 'lucide-react';
import { cn } from '@/lib/format';
import { CategoryIcon } from '@/components/ui/CategoryIcon';

interface Props {
  /** The tiny preview made at upload (a data URL); never the full photo. */
  blur?: string | null;
  category?: { icon?: string | null; color?: string | null; name?: string } | null;
  /** Photos on the report; a count shows when there is more than one. */
  count?: number;
  className?: string;
}

/**
 * Small picture for lists and cards. Evidence photos stay blurred until someone opens
 * the report and chooses to see one, so this shows only the softened upload preview.
 * A report without a photo shows its category instead.
 */
export function PreviewThumb({ blur, category, count, className }: Props) {
  if (blur) {
    return (
      <span className={cn('relative block flex-shrink-0 overflow-hidden rounded-md bg-base-700', className)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={blur} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover scale-125 blur-[5px]" />
        {count && count > 1 ? (
          <span className="absolute bottom-1 right-1 inline-flex items-center gap-0.5 h-[18px] px-1.5 rounded-full bg-black/60 text-white text-[10.5px] font-semibold">
            <Images className="w-3 h-3" aria-hidden />{count}
          </span>
        ) : null}
      </span>
    );
  }
  return (
    <span
      className={cn('cat-tile cat-ink relative flex flex-shrink-0 items-center justify-center rounded-md', className)}
      style={{ '--cat': category?.color ?? '#0F6B65' } as React.CSSProperties}
      title={category?.name}
    >
      <CategoryIcon icon={category?.icon} className="w-[44%] h-[44%]" />
    </span>
  );
}
