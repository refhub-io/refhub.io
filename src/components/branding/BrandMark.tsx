import { cn } from '@/lib/utils';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';

interface BrandMarkProps {
  className?: string;
  alt?: string;
}

export function BrandMark({ className, alt = 'refhub logo' }: BrandMarkProps) {
  return (
    // The frame carries the size, background and padding; the picture fills it.
    <span className={cn('inline-block size-10 shrink-0 rounded-full dark:bg-[hsl(var(--blush))] dark:p-[0.12em]', className)}>
      <ProgressiveImage src="/assets/bibbi/mark.svg" alt={alt} className="block size-full rounded-full" />
    </span>
  );
}

interface WordmarkProps {
  className?: string;
}

export function Wordmark({ className }: WordmarkProps) {
  return (
    <span className={cn('inline-flex items-center gap-[0.35em] text-2xl font-extrabold tracking-[-0.055em] text-foreground', className)}>
      <BrandMark alt="" className="size-[1.65em]" />
      <span>refhub.io</span>
    </span>
  );
}
