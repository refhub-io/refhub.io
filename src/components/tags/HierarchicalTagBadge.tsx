import { ChevronRight, Check } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { getHierarchicalColor, getTagParentChain } from '@/lib/tagHierarchy';
import { cn } from '@/lib/utils';
import type { Tag } from '@/types/database';

interface HierarchicalTagBadgeProps {
  tag: Tag;
  allTags: Tag[];
  isSelected?: boolean;
  onClick?: () => void;
  showHierarchy?: boolean;
  size?: 'sm' | 'default';
}

export function HierarchicalTagBadge({
  tag,
  allTags,
  isSelected = false,
  onClick,
  showHierarchy = true,
  size = 'default',
}: HierarchicalTagBadgeProps) {
  const parentChain = showHierarchy ? getTagParentChain(tag, allTags) : [];
  // A tag may have any user-picked color. Keep the name readable in both themes.
  const label = (
    <>
      <span
        aria-hidden="true"
        className="size-2 shrink-0 rounded-full ring-1 ring-foreground/30"
        style={{ backgroundColor: getHierarchicalColor(tag, allTags) }}
      />
      <span className="min-w-0 [overflow-wrap:anywhere]">#{tag.name}</span>
      {isSelected && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
    </>
  );
  const classes = cn(
    'inline-flex max-w-full items-center gap-1.5 rounded-full border font-mono text-xs font-medium',
    size === 'sm' ? 'px-2 py-0.5' : 'px-2.5 py-1',
    isSelected ? 'border-primary bg-primary text-primary-foreground' : 'bg-muted text-foreground',
    onClick && 'min-h-8 border-input hover:border-primary',
  );
  const badge = onClick ? (
    <button type="button" className={classes} aria-pressed={isSelected} onClick={onClick}>{label}</button>
  ) : (
    <span className={classes}>{label}</span>
  );

  if (!parentChain.length) return badge;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent className="flex flex-wrap items-center gap-1 font-mono text-xs">
          {parentChain.map(parent => (
            <span key={parent.id} className="inline-flex items-center gap-1">
              {parent.name}
              <ChevronRight className="size-3" aria-hidden="true" />
            </span>
          ))}
          {tag.name}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
