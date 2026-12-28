import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

interface LoadingSpinnerProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'default' | 'subtle' | 'inverted' | 'gradient';
  className?: string;
  /** Keep the width of the longest word and three dots, for a loader centred on its own. */
  fixedWidth?: boolean;
}

interface LoadingTextProps {
  text?: string;
  dots?: boolean;
  className?: string;
}






// Short words for the compact spinner replacement below — loadingMessages
// above is for full-sentence contexts (Loader), these need to fit
// inline next to other UI (buttons, headers) without wrapping.
const spinnerWords = ['loading', 'fetching', 'syncing', 'indexing', 'computing', 'parsing'];
// The width of the longest text it shows (a word and three dots). A centred loader keeps it
// (fixedWidth), so it doesn't slide as the words change; the dots always have their own slot, so
// nothing beside them jitters (the e2e layout check counted both as shifts).
const SPINNER_WIDTH = `${Math.max(...spinnerWords.map((word) => word.length)) + 3}ch`;

// Text-based "spinner": a CSS animate-spin ring can visually freeze mid-
// rotation under heavy compositor load (e.g. many backdrop-blur layers on
// screen at once) while the page stays fully interactive — the animation
// itself just never gets composited. Cycling text is driven by React state
// on the main thread, so it can't get stuck the same way.
export function LoadingSpinner({ size = 'md', variant = 'default', className, fixedWidth = false }: LoadingSpinnerProps) {
  const [wordIndex, setWordIndex] = useState(0);
  const [dotCount, setDotCount] = useState(0);

  useEffect(() => {
    const wordInterval = setInterval(() => {
      setWordIndex((i) => (i + 1) % spinnerWords.length);
    }, 1600);
    const dotInterval = setInterval(() => {
      setDotCount((d) => (d + 1) % 4);
    }, 400);
    return () => {
      clearInterval(wordInterval);
      clearInterval(dotInterval);
    };
  }, []);

  const sizeClasses = {
    xs: 'text-[10px]',
    sm: 'text-xs',
    md: 'text-sm',
    lg: 'text-base',
    xl: 'text-lg'
  };

  const variantClasses = {
    default: 'text-primary',
    subtle: 'text-muted-foreground',
    inverted: 'text-foreground',
    gradient: 'text-gradient'
  };

  return (
    <span className={cn(
      "font-mono select-none whitespace-nowrap",
      fixedWidth && "inline-block text-left",
      sizeClasses[size],
      variantClasses[variant],
      className
    )} style={fixedWidth ? { width: SPINNER_WIDTH } : undefined}>
      {spinnerWords[wordIndex]}<span data-spinner-dots className="inline-block text-left" style={{ width: '3ch' }}>{'.'.repeat(dotCount)}</span>
    </span>
  );
}

// Loading text with optional animated dots
function LoadingText({ text, dots = true, className }: LoadingTextProps) {
  const [dotCount, setDotCount] = useState(0);

  useEffect(() => {
    if (!dots) return;
    
    const interval = setInterval(() => {
      setDotCount(prev => (prev + 1) % 4);
    }, 400);
    
    return () => clearInterval(interval);
  }, [dots]);

  return (
    <span className={cn("font-mono text-sm text-muted-foreground", className)}>
      {text}
      {dots && <span className="inline-block w-4">{'.'.repeat(dotCount)}</span>}
    </span>
  );
}

/**
 * The one loader for a page that's loading: the cycling spinner and a `// loading_<what>` line.
 * It fills its container, so a page shows it in its content area with the sidebar in place
 * (the app shell's content area); `fullScreen` is for when there's no layout yet, before sign-in is known.
 */
export function PageLoader({ message, fullScreen = false, className }: { message: string; fullScreen?: boolean; className?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-1 flex-col items-center justify-center py-20 text-center',
        fullScreen ? 'min-h-screen bg-background' : 'min-h-[50vh]',
        className,
      )}
    >
      <LoadingSpinner size="lg" fixedWidth />
      <LoadingText text={`// ${message.replace(/^\/\/\s*/, '')}`} className="mt-3" />
    </div>
  );
}

// Minimal loading indicator for icon-sized slots (buttons, inline status
// rows) — bouncing dots instead of a spinning ring: a ring frozen mid-
// rotation reads as visibly broken, but a few dots read fine even paused.
export function SpinnerLoader({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center justify-center gap-0.5", className)}>
      <div className="w-1 h-1 rounded-full bg-current animate-bounce" style={{ animationDelay: '0ms' }} />
      <div className="w-1 h-1 rounded-full bg-current animate-bounce" style={{ animationDelay: '150ms' }} />
      <div className="w-1 h-1 rounded-full bg-current animate-bounce" style={{ animationDelay: '300ms' }} />
    </div>
  );
}
