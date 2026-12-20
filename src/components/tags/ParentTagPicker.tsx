import type { Tag } from '@/types/database';
import { TagPickerPopover } from './TagPickerPopover';

interface ParentTagPickerProps {
  tags: Tag[];
  parentId: string | null;
  onChange: (parentId: string | null) => void;
  className?: string;
}

/** Where a new tag goes: under another tag, or, with that tag picked off again, at the top level. */
export function ParentTagPicker({ tags, parentId, onChange, className }: ParentTagPickerProps) {
  const parent = tags.find((tag) => tag.id === parentId);
  return (
    <TagPickerPopover
      tags={tags}
      selectedIds={parent ? [parent.id] : []}
      onToggle={(tagId) => onChange(tagId === parentId ? null : tagId)}
      label={parent ? `under #${parent.name}` : 'no_parent'}
      ariaLabel="parent tag"
      closeOnPick
      className={className}
    />
  );
}
