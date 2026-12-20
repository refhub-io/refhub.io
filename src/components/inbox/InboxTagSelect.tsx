import { TagPickerPopover } from '@/components/tags/TagPickerPopover';
import type { Tag } from '@/types/database';

interface InboxTagSelectProps {
  tags: Tag[];
  selectedTagIds: string[];
  onTagsChange: (tagIds: string[]) => void;
  className?: string;
}

/** The tags an inbox item is filed with, for its card and its table row. */
export function InboxTagSelect({ tags, selectedTagIds, onTagsChange, className }: InboxTagSelectProps) {
  const count = selectedTagIds.length;
  return (
    <TagPickerPopover
      tags={tags}
      selectedIds={selectedTagIds}
      onToggle={(tagId) => onTagsChange(
        selectedTagIds.includes(tagId) ? selectedTagIds.filter((id) => id !== tagId) : [...selectedTagIds, tagId],
      )}
      label={count === 0 ? 'select_tags...' : `${count} tag${count !== 1 ? 's' : ''}_selected`}
      modal={false}
      className={className}
    />
  );
}
