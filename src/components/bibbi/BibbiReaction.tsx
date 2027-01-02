import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import { cn } from '@/lib/utils';
import { BIBBI_REACTIONS, type BibbiMood } from './bibbiReactions';

const SIZES = {
  sm: { className: 'size-16', px: 64 },
  md: { className: 'size-24', px: 96 },
  lg: { className: 'size-32', px: 128 },
  xl: { className: 'size-40', px: 160 },
} as const;

/**
 * bibbi reacting to what's on screen (an empty vault, a search that finds nothing, a finished
 * import), on the soft pink tile with rounded corners. The tile is drawn here, the picture is bibbi
 * alone, so every reaction sits on the same tile in both themes. Decoration unless `alt` says
 * something; the words beside it carry the meaning.
 */
export function BibbiReaction({ mood, size = 'md', alt = '', className, priority = false }: {
  mood: BibbiMood;
  size?: keyof typeof SIZES;
  alt?: string;
  className?: string;
  priority?: boolean;
}) {
  const { className: sizeClass, px } = SIZES[size];
  return (
    <span
      data-bibbi-reaction={mood}
      className={cn('relative inline-flex shrink-0 overflow-hidden rounded-[30%] bg-[hsl(var(--blush))]', sizeClass, className)}
    >
      <ProgressiveImage src={BIBBI_REACTIONS[mood]} sizes={`${px}px`} alt={alt} className="size-full" priority={priority} />
    </span>
  );
}
