import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useTagTree } from '@/hooks/useTagTree';
import { typedTagName } from '@/lib/tagHierarchy';
import type { TagSuggestion } from '@/lib/tagSuggestions';
import type { Tag } from '@/types/database';
import { HierarchicalTagBadge } from './HierarchicalTagBadge';
import { ParentTagPicker } from './ParentTagPicker';
import { TagPicker } from './TagPicker';
import { TagSuggestions } from './TagSuggestions';

interface HierarchicalTagSelectorProps {
  tags: Tag[];
  selectedTagIds: string[];
  onToggleTag: (tagId: string) => void;
  onCreateTag: (name: string, parentId?: string) => Promise<Tag | null>;
  suggestions?: TagSuggestion[];
}

/** A paper's tags: the ones it has, and the tree to pick more from, or create one as you search. */
export function HierarchicalTagSelector({ tags, selectedTagIds, onToggleTag, onCreateTag, suggestions = [] }: HierarchicalTagSelectorProps) {
  const tree = useTagTree(tags, selectedTagIds);
  const [parentId, setParentId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const newName = typedTagName(tree.query);
  // Tag names are unique within a vault, and the same name in another case is the same tag to a
  // reader: a name that exists already is picked, never offered for creating a second time.
  const existing = useMemo(
    () => (newName ? tags.find((tag) => tag.name.trim().toLowerCase() === newName.toLowerCase()) : undefined),
    [tags, newName],
  );

  // A new tag's parent must be one of the vault's own tags. `tags` also includes the signed-in
  // user's personal ones (vault_id IS NULL) for display (#233), and row-level security would hide
  // such a parent from every other collaborator. PublicationList filters TagManager's the same way.
  const possibleParents = useMemo(() => tags.filter((tag) => tag.vault_id != null), [tags]);

  const createTag = async () => {
    if (existing) {
      if (!selectedTagIds.includes(existing.id)) onToggleTag(existing.id);
      tree.setQuery('');
      return;
    }
    if (!newName || isCreating) return;
    setIsCreating(true);
    const tag = await onCreateTag(newName, parentId ?? undefined);
    if (tag) {
      onToggleTag(tag.id);
      tree.setQuery('');
      setParentId(null);
    }
    setIsCreating(false);
  };

  return (
    <div className="space-y-3 min-w-0">
      <Label className="font-semibold font-mono">tags</Label>

      {selectedTagIds.length > 0 && (
        <div className="flex flex-wrap gap-2 p-3 bg-muted/30 rounded-lg border border-border min-w-0">
          {tree.all.filter((tag) => selectedTagIds.includes(tag.id)).map((tag) => (
            <HierarchicalTagBadge key={tag.id} tag={tag} allTags={tags} isSelected onClick={() => onToggleTag(tag.id)} />
          ))}
        </div>
      )}

      <TagSuggestions suggestions={suggestions} tags={tags} onPick={onToggleTag} />

      <TagPicker
        tree={tree}
        selectedIds={selectedTagIds}
        onToggle={onToggleTag}
        onEnterWithoutMatch={() => { void createTag(); }}
        placeholder="search_or_create_tag..."
        listClassName="max-h-48 overflow-y-auto overflow-x-hidden p-2 bg-card/50 rounded-lg border border-border"
      />

      {newName && !existing && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" className="min-w-0 max-w-full font-mono text-xs" onClick={() => { void createTag(); }} disabled={isCreating}>
            <Plus className="w-3.5 h-3.5 mr-1 shrink-0" />
            <span className="truncate">create #{newName}</span>
          </Button>
          {possibleParents.length > 0 && <ParentTagPicker tags={possibleParents} parentId={parentId} onChange={setParentId} />}
        </div>
      )}
    </div>
  );
}
