import { cn } from '@/lib/utils';

interface AuthProviderBadgeProps {
  className?: string;
}

export function AuthProviderBadge({ className }: AuthProviderBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-1 text-[9px] font-semibold tracking-wide font-mono',
        'border-primary/30 bg-secondary text-secondary-foreground',
        className
      )}
    >
      last_used
    </span>
  );
}
