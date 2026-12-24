import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { MORPH } from './ProgressiveImage';

type State = 'loading' | 'loaded' | 'failed';
// Pictures already shown this session start sharp, as in ProgressiveImage.
const shown = new Set<string>();

/**
 * A picture from someone else's URL (an avatar): nothing to pre-blur, so the fallback that's shown
 * without it (a generated avatar, initials) is the placeholder, blurred while the picture loads;
 * the picture then morphs in on top. If the URL fails, the fallback sharpens and stays.
 * Give its size with className, so nothing shifts.
 */
export function ProgressiveRemoteImage({ src, alt, fallback, className, imgClassName, style }: {
  src: string;
  alt: string;
  fallback: ReactNode;
  className?: string;
  imgClassName?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<State>(() => (shown.has(src) ? 'loaded' : 'loading'));
  useEffect(() => {
    setState(shown.has(src) ? 'loaded' : 'loading');
    const img = ref.current;
    if (img?.complete && img.naturalWidth > 0) { shown.add(src); setState('loaded'); }
  }, [src]);
  return (
    <span data-state={state} className={cn('relative inline-block shrink-0 overflow-hidden', className)} style={style}>
      <span aria-hidden={state === 'loaded'} className={cn('absolute inset-0 flex items-center justify-center', MORPH, state === 'loading' && 'scale-105 blur-sm', state === 'loaded' && 'opacity-0')}>
        {fallback}
      </span>
      {state !== 'failed' && (
        <img
          ref={ref}
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => { shown.add(src); setState('loaded'); }}
          onError={() => setState('failed')}
          className={cn('absolute inset-0 h-full w-full object-cover', MORPH, state === 'loaded' ? 'scale-100 opacity-100 blur-0' : 'scale-105 opacity-0 blur-md', imgClassName)}
        />
      )}
    </span>
  );
}
