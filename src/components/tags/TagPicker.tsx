import type { TagTreeState } from '@/hooks/useTagTree';
import { HierarchicalTagBadge } from './HierarchicalTagBadge';
import { TagTree } from './TagTree';

interface TagPickerProps {
  tree: TagTreeState;
  selectedIds: string[];
  onToggle: (tagId: string) => void;
  /** Enter when the search found nothing. When it found one tag, Enter picks it. */
  onEnterWithoutMatch?: () => void;
  placeholder?: string;
  listClassName?: string;
}

/** A tag tree to pick from. Its `tree` comes from useTagTree(tags, selectedIds). */
export function TagPicker({ tree, selectedIds, onToggle, onEnterWithoutMatch, placeholder, listClassName }: TagPickerProps) {
  const pick = (tagId: string, parentId: string | null) => {
    // Its parents may be open only because it was selected: keep them open when it no longer is.
    tree.open(parentId);
    onToggle(tagId);
  };

  const handleEnter = () => {
    if (!tree.isSearching) return;
    if (tree.rows.length === 0) onEnterWithoutMatch?.();
    // The rows are the matches and their parents, so a single match comes last, under its parents.
    const last = tree.rows[tree.rows.length - 1];
    if (last && tree.rows.length === (last.parentChain?.length ?? 0) + 1) pick(last.id, last.parent_id);
  };

  return (
    <TagTree
      tree={tree}
      onSearchEnter={handleEnter}
      placeholder={placeholder}
      listClassName={listClassName}
      renderTag={(tag) => (
        <HierarchicalTagBadge
          tag={tag}
          allTags={tree.all}
          isSelected={selectedIds.includes(tag.id)}
          onClick={() => pick(tag.id, tag.parent_id)}
          showHierarchy={false}
        />
      )}
    />
  );
}
