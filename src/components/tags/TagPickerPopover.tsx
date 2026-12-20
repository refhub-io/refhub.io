import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useTagTree } from '@/hooks/useTagTree';
import { cn } from '@/lib/utils';
import type { Tag } from '@/types/database';
import { TagPicker } from './TagPicker';

interface TagPickerPopoverProps {
  tags: Tag[];
  selectedIds: string[];
  onToggle: (tagId: string) => void;
  /** The button's text: what's picked, or what to do. */
  label: string;
  ariaLabel?: string;
  /** For picking a single tag. */
  closeOnPick?: boolean;
  /**
   * On by default: in a dialog, which locks scrolling outside itself, the list only scrolls in a modal
   * popover. Off lets the first click outside reach what it's on, instead of only closing this.
   */
  modal?: boolean;
  className?: string;
}

/** TagPicker behind a button, where there's no room for the tree itself. */
export function TagPickerPopover({ tags, selectedIds, onToggle, label, ariaLabel, closeOnPick = false, modal = true, className }: TagPickerPopoverProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen} modal={modal}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" aria-label={ariaLabel} className={cn('justify-between gap-2 font-mono text-xs', className)}>
          <span className="truncate">{label}</span>
          <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] p-3" align="start">
        <PopoverTree
          tags={tags}
          selectedIds={selectedIds}
          onToggle={(tagId) => {
            onToggle(tagId);
            if (closeOnPick) setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Mounted only while the popover is open, so each opening starts with an empty search. */
function PopoverTree({ tags, selectedIds, onToggle }: Pick<TagPickerPopoverProps, 'tags' | 'selectedIds' | 'onToggle'>) {
  const tree = useTagTree(tags, selectedIds);
  return <TagPicker tree={tree} selectedIds={selectedIds} onToggle={onToggle} listClassName="max-h-64 overflow-y-auto" />;
}
