import { useCallback, useMemo, useState } from 'react';
import type { Tag } from '@/types/database';
import { buildTagTree, flattenTagTree, typedTagName, visibleTags } from '@/lib/tagHierarchy';

/** Up to this many tags, the whole tree starts open: there's nothing to gain from hiding any. */
const OPEN_ALL_UP_TO = 20;

const NONE: string[] = [];

/**
 * A searchable, collapsible tag tree: what to show, and how to change it. Draw it with TagTree.
 * In a long list, parents start closed, except those with a selected tag under them.
 */
export function useTagTree(tags: Tag[], selectedIds: string[] = NONE) {
  const [query, setQuery] = useState('');
  // Parents opened or closed by hand; the others follow the default.
  const [openByHand, setOpenByHand] = useState<Record<string, boolean>>({});

  const all = useMemo(() => flattenTagTree(buildTagTree(tags)), [tags]);
  const byId = useMemo(() => new Map(all.map((tag) => [tag.id, tag])), [all]);
  const openByDefault = useMemo(() => {
    if (all.length <= OPEN_ALL_UP_TO) return new Set(all.map((tag) => tag.id));
    return new Set(selectedIds.flatMap((id) => byId.get(id)?.parentChain?.map((parent) => parent.id) ?? []));
  }, [all, byId, selectedIds]);

  const isOpen = useCallback((tagId: string) => openByHand[tagId] ?? openByDefault.has(tagId), [openByHand, openByDefault]);
  const rows = useMemo(() => visibleTags(all, query, isOpen), [all, query, isOpen]);

  const toggle = useCallback((tagId: string) => {
    setOpenByHand((prev) => ({ ...prev, [tagId]: !(prev[tagId] ?? openByDefault.has(tagId)) }));
  }, [openByDefault]);

  /** Opens a tag and everything above it, and keeps them open. */
  const open = useCallback((tagId: string | null | undefined) => {
    const tag = tagId ? byId.get(tagId) : undefined;
    if (!tag) return;
    const ids = [tag.id, ...(tag.parentChain ?? []).map((parent) => parent.id)];
    setOpenByHand((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [id, true])) }));
  }, [byId]);

  return { all, rows, query, setQuery, isSearching: typedTagName(query) !== '', isOpen, toggle, open };
}

export type TagTreeState = ReturnType<typeof useTagTree>;
