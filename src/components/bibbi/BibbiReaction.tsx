import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import { cn } from '@/lib/utils';
import { BIBBI_REACTIONS, BIBBI_SIZES, type BibbiMood } from './bibbiReactions';


/**
 * bibbi reacting to what's on screen (an empty vault, a search that finds nothing, a finished
 * import), on the soft pink tile with rounded corners. The tile is drawn here, the picture is bibbi
 * alone, so every reaction sits on the same tile in both themes. Decoration unless `alt` says
 * something; the words beside it carry the meaning.
 */
export function BibbiReaction({ mood, size = 'md', alt = '', className, priority = false }: {
  mood: BibbiMood;
  size?: keyof typeof BIBBI_SIZES;
  alt?: string;
  className?: string;
  priority?: boolean;
}) {
  const { className: sizeClass, px } = BIBBI_SIZES[size];
  return (
    <span
      data-bibbi-reaction={mood}
      className={cn('relative inline-flex shrink-0 overflow-hidden rounded-[30%] bg-[hsl(var(--blush))] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-300', sizeClass, className)}
    >
      <ProgressiveImage src={BIBBI_REACTIONS[mood]} sizes={`${px}px`} alt={alt} className="size-full" priority={priority} />
    </span>
  );
}
