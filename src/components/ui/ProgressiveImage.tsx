import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import manifest from '@/generated/image-manifest.json';
import { cn } from '@/lib/utils';

type Entry = { width: number; height: number; placeholder: string; srcset: { src: string; width: number }[] };
const pictures = manifest as Record<string, Entry>;

// Pictures already shown this session start sharp: the same one again (bibbi beside each chat
// message) shouldn't blur and refocus every time.
const shown = new Set<string>();

/** The fade from blurred to sharp: both layers move together, so it reads as one picture focusing. */
export const MORPH = 'transition-[opacity,filter,transform] duration-700 ease-out motion-reduce:transition-none';

/**
 * One of the app's own pictures (public/assets): it holds its exact shape from the first frame,
 * shows a blurred placeholder at once, and morphs into the picture when it has loaded.
 * Responsive sizes and placeholders come from scripts/build-images.mjs
 * (src/generated/image-manifest.json). Give its size with className (size-28, w-40 …); `sizes`
 * tells the browser how wide it shows, so it fetches the smallest copy that's sharp enough.
 * `priority` for the main picture of a page: loads first, not lazily.
 */
export function ProgressiveImage({ src, alt, className, sizes, priority = false }: {
  src: string;
  alt: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  const entry = pictures[src];
  const ref = useRef<HTMLImageElement>(null);
  const [loaded, setLoadedState] = useState(() => shown.has(src));
  // Already there when it first appears (preloaded, cached): no loading to cover, so no morph.
  const [instant, setInstant] = useState(() => shown.has(src));
  const setLoaded = (value: boolean) => { if (value) shown.add(src); setLoadedState(value); };
  // A preloaded or cached picture can be complete before React attaches onLoad. Checked before the
  // first paint (layout effect), so it shows at once instead of hidden for a frame and then morphing.
  useLayoutEffect(() => {
    if (ref.current?.complete && ref.current.naturalWidth > 0) { shown.add(src); setLoadedState(true); setInstant(true); }
  }, [src]);
  useEffect(() => {
    if (!entry && import.meta.env.DEV) console.warn(`ProgressiveImage: ${src} isn't in the image manifest; run npm run images:build`);
  }, [entry, src]);

  if (!entry) {
    return <img src={src} alt={alt} className={className} loading={priority ? 'eager' : 'lazy'} decoding="async" />;
  }
  const srcSet = entry.srcset.length ? entry.srcset.map((v) => `${v.src} ${v.width}w`).join(', ') : undefined;
  return (
    <span
      data-loaded={loaded ? 'true' : 'false'}
      className={cn('relative inline-block shrink-0 overflow-hidden align-middle', className)}
      style={{ aspectRatio: `${entry.width} / ${entry.height}` }}
    >
      <img
        aria-hidden="true"
        alt=""
        src={entry.placeholder}
        className={cn('absolute inset-0 h-full w-full scale-110 object-cover blur-lg', !instant && MORPH, loaded && 'opacity-0')}
      />
      <img
        ref={ref}
        src={src}
        srcSet={srcSet}
        sizes={srcSet ? sizes : undefined}
        alt={alt}
        width={entry.width}
        height={entry.height}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        // React 18 doesn't know fetchPriority: pass the HTML attribute itself
        {...(priority ? { fetchpriority: 'high' } : {})}
        onLoad={() => setLoaded(true)}
        className={cn('absolute inset-0 h-full w-full object-cover', !instant && MORPH, loaded ? 'scale-100 opacity-100 blur-0' : 'scale-105 opacity-0 blur-xl')}
      />
    </span>
  );
}
