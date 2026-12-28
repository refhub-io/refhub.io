import { cn } from "@/lib/utils";

/**
 * A placeholder in the shape of content still loading. A light band sweeps across it (the shimmer);
 * for people who ask for less motion it stands still. Hidden from screen readers: the loading region
 * around it says what is loading.
 */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "rounded-md bg-muted bg-[linear-gradient(90deg,hsl(var(--muted))_0%,hsl(var(--muted-foreground)/0.14)_50%,hsl(var(--muted))_100%)] bg-[length:200%_100%] animate-shimmer motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
