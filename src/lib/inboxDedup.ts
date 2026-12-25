// src/lib/inboxDedup.ts
import { findDuplicate } from './dupeDetection';
import type { Publication } from '@/types/database';

/**
 * The existing publication an inbox item duplicates, by the same rule as manual add and import
 * (lib/dupeDetection findDuplicate): same DOI, or a strict title/author/year match.
 */
export function findDuplicateForItem(
  parsedFields: Partial<Publication>,
  existingPublications: Publication[],
): Publication | null {
  return findDuplicate(parsedFields, existingPublications)?.publication ?? null;
}

type DuplicateColumns = { duplicate_of_publication_id: string | null; duplicate_of_vault_publication_id: string | null };
type FiledColumns = { filed_publication_id: string | null; filed_vault_publication_id: string | null };

/**
 * Where an item's duplicate is stored: a library record, or a vault copy that has none (forks
 * and API imports make those). One of the pair at most, as the table checks.
 */
export function duplicateColumns(duplicateId: string | null, isVaultCopy: boolean): DuplicateColumns {
  return {
    duplicate_of_publication_id: duplicateId && !isVaultCopy ? duplicateId : null,
    duplicate_of_vault_publication_id: duplicateId && isVaultCopy ? duplicateId : null,
  };
}

/** The paper an item duplicates, whichever kind it is, or null. */
export function duplicateIdOf(item: Partial<DuplicateColumns>): string | null {
  return item.duplicate_of_publication_id ?? item.duplicate_of_vault_publication_id ?? null;
}

/** What merging files the item as: the paper it duplicates, in the matching column. Null without one. */
export function mergeColumns(item: Partial<DuplicateColumns>): FiledColumns | null {
  if (item.duplicate_of_publication_id) return { filed_publication_id: item.duplicate_of_publication_id, filed_vault_publication_id: null };
  if (item.duplicate_of_vault_publication_id) return { filed_publication_id: null, filed_vault_publication_id: item.duplicate_of_vault_publication_id };
  return null;
}
