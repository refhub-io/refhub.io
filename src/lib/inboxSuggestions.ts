// src/lib/inboxSuggestions.ts
import { scorePair, DUPE_PRESETS } from './dupeDetection';
import { findDuplicateForItem } from './inboxDedup';
import { suggestTags, topicSimilarities } from './tagSuggestions';
import type { Publication, Tag, Vault } from '@/types/database';

// Reuses the same weighted title/author/year/venue heuristic
// findDuplicateForItem already relies on (via DUPE_PRESETS), instead of the
// separate, much cruder token-overlap scorer this file used to compute on
// its own -- that mismatch between two different similarity functions was
// exactly why a paper could be correctly flagged as a duplicate but still
// get no vault suggestion at all: the two functions disagreed on how
// similar the same pair of papers actually was.
//
// A lower bar than DUPE_PRESETS.loose's own 0.6 threshold on purpose: this
// is a suggestion the user reviews and can freely override, not a duplicate
// verdict, so a false positive here is cheap while a false negative just
// looks like the feature doing nothing.
const SUGGESTION_THRESHOLD = 0.35;

function itemPublicationScore(parsedFields: Partial<Publication>, pub: Publication): number {
  return scorePair(parsedFields, pub, DUPE_PRESETS.loose).score;
}

/** Scores each vault by its best-matching existing publication; returns the
 * top vault if its score clears SUGGESTION_THRESHOLD, else null. */
export function suggestVaultForItem(
  parsedFields: Partial<Publication>,
  publications: Publication[],
  vaults: Vault[],
  publicationVaultsMap: Record<string, string[]>,
): string | null {
  let bestVaultId: string | null = null;
  let bestScore = 0;

  for (const vault of vaults) {
    const vaultPublications = publications.filter((p) => publicationVaultsMap[p.id]?.includes(vault.id));
    for (const pub of vaultPublications) {
      const score = itemPublicationScore(parsedFields, pub);
      if (score > bestScore) {
        bestScore = score;
        bestVaultId = vault.id;
      }
    }
  }

  return bestScore >= SUGGESTION_THRESHOLD ? bestVaultId : null;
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

  const paper = { title: parsedFields.title ?? '', abstract: parsedFields.abstract ?? null, keywords: parsedFields.keywords ?? null };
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
