import { cn } from '@/lib/utils';

interface BrandMarkProps {
  className?: string;
  alt?: string;
}

export function BrandMark({ className, alt = 'refhub logo' }: BrandMarkProps) {
  return (
    <img
      src="/assets/bibbi/mark.svg"
      alt={alt}
      width={40}
      height={40}
      className={cn('shrink-0 rounded-full dark:bg-[hsl(var(--blush))] dark:p-[0.12em]', className)}
    />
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
