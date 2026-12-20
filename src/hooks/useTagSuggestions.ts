import { useMemo } from 'react';
import type { Tag } from '@/types/database';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { suggestTags, topicSimilarities, type TagSuggestion } from '@/lib/tagSuggestions';
import { tagIdsByPaper } from '@/lib/tagIdsByPaper';
import type { WholeVault } from '@/lib/vaultPaging';

interface UseTagSuggestionsOptions {
  /** The paper's id, or null for one that isn't saved yet. */
  paperId: string | null;
  /** The paper as typed. */
  title: string | null | undefined;
  abstract: string | null | undefined;
  keywords: string | null | undefined;
  selectedTagIds: string[];
  /** Ids of the papers it's related to. */
  linkedIds: string[];
  /** The vault's papers and their tags, to learn from; null while it loads, or outside a vault. */
  wholeVault: WholeVault | null | undefined;
  tags: Tag[];
}

const NONE: TagSuggestion[] = [];

/** Tags of the vault that fit the paper being edited, following what's typed. Those it has are left out. */
export function useTagSuggestions({
  paperId, title, abstract, keywords, selectedTagIds, linkedIds, wholeVault, tags,
}: UseTagSuggestionsOptions): TagSuggestion[] {
  const typed = useMemo(
    () => ({ title: title ?? '', abstract: abstract ?? null, keywords: (keywords ?? '').split(',') }),
    [title, abstract, keywords],
  );
  const paper = useDebouncedValue(typed, 400);

  const vault = useMemo(() => {
    if (!wholeVault) return null;
    return {
      others: wholeVault.publications.filter((other) => other.id !== paperId),
      tagIdsByPaper: tagIdsByPaper(wholeVault.publicationTags, wholeVault.publications),
    };
  }, [wholeVault, paperId]);
  // Comparing the paper with every other is the costly part: only when one of them changes.
  const similarities = useMemo(() => (vault ? topicSimilarities(paper, vault.others) : []), [paper, vault]);
  // Only the vault's own: `tags` also has the user's personal ones, which the others can't see (#233).
  const vaultTags = useMemo(() => tags.filter((tag) => tag.vault_id != null), [tags]);

  const linkedKey = linkedIds.join();
  return useMemo(() => {
    if (!vault || !paper.title.trim()) return NONE;
    return suggestTags({
      paper, ...vault, similarities, selectedTagIds, linkedIds: new Set(linkedKey.split(',')), tags: vaultTags,
    });
  }, [paper, vault, similarities, selectedTagIds, linkedKey, vaultTags]);
}
