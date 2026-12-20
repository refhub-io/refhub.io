// src/lib/inboxSuggestions.ts
import { findDuplicateForItem } from './inboxDedup';
import { suggestTags, topicSimilarities } from './tagSuggestions';
import type { Publication, Tag, Vault } from '@/types/database';

/** What an item says about its topic. */
const itemText = ({ title, abstract, keywords }: Partial<Publication>) => ({
  title: title ?? '', abstract: abstract ?? null, keywords: keywords ?? null,
});

/** How many of a vault's papers have to be like the item for it to fit fully. */
const CLOSEST_PAPERS = 3;
/**
 * The inbox selects the vault it suggests, so a weak fit is no suggestion, least of all one that
 * another vault comes close to: half the runner-up's score is taken off before it's held to this.
 */
const MIN_VAULT_LEAD = 0.1;

/**
 * The vault an item belongs in, or null if none fits. One that duplicates a paper goes with it; any
 * other goes by topic: how much it's like the vault's closest papers, and its name and description.
 * Always averaged over the same number of papers, since a large vault has a few that are a little
 * like anything.
 */
export function suggestVaultForItem(
  parsedFields: Partial<Publication>,
  publications: Publication[],
  vaults: Vault[],
  publicationVaultsMap: Record<string, string[]>,
): string | null {
  const duplicate = findDuplicateForItem(parsedFields, publications);
  const duplicateVault = duplicate && vaults.find(({ id }) => publicationVaultsMap[duplicate.id]?.includes(id));
  if (duplicateVault) return duplicateVault.id;

  // Compared all at once: how rare a word is depends on what it's compared with.
  const similarities = topicSimilarities(itemText(parsedFields), [
    ...publications,
    ...vaults.map(({ name, description }) => ({ title: name, abstract: description, keywords: null })),
  ]);
  const scored = vaults.map(({ id }, i) => {
    const closest = similarities.slice(0, publications.length)
      .filter((_, j) => publicationVaultsMap[publications[j].id]?.includes(id))
      .sort((a, b) => b - a)
      .slice(0, CLOSEST_PAPERS);
    const papers = closest.reduce((sum, similarity) => sum + similarity, 0) / CLOSEST_PAPERS;
    return { id, score: 1 - (1 - papers) * (1 - similarities[publications.length + i]) };
  });
  const [best, runnerUp] = scored.sort((a, b) => b.score - a.score);
  return best && best.score - (runnerUp?.score ?? 0) / 2 >= MIN_VAULT_LEAD ? best.id : null;
}

/** The inbox selects the tags it suggests, so it asks for stronger evidence than a list to pick from. */
const MIN_TAG_SCORE = 0.5;

/**
 * Tags for an item in the suggested vault. One that duplicates a paper there gets that paper's
 * tags; any other gets those that fit its topic (suggestTags), out of the vault's own.
 */
export function suggestTagsForItem(
  parsedFields: Partial<Publication>,
  suggestedVaultId: string | null,
  publications: Publication[],
  publicationVaultsMap: Record<string, string[]>,
  publicationTagsMap: Record<string, string[]>,
  tags: Tag[],
): string[] {
  if (!suggestedVaultId) return [];
  const others = publications.filter((p) => publicationVaultsMap[p.id]?.includes(suggestedVaultId));

  const duplicate = findDuplicateForItem(parsedFields, others);
  if (duplicate) return publicationTagsMap[duplicate.id] ?? [];

  const paper = itemText(parsedFields);
  return suggestTags({
    paper,
    others,
    similarities: topicSimilarities(paper, others),
    tagIdsByPaper: publicationTagsMap,
    linkedIds: new Set(),
    selectedTagIds: [],
    tags: tags.filter((tag) => tag.vault_id === suggestedVaultId),
  }).filter(({ score }) => score >= MIN_TAG_SCORE).map(({ tagId }) => tagId);
}
