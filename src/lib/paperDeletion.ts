// Deleting papers from "all papers" (#338): a paper lives as a library record plus a copy in each
// vault it was added to. Deleting only the library record left the copies behind, and they came
// back as papers of their own. These helpers list where each paper lives and plan which rows to
// delete for the vaults the user picks.
import type { Publication, Vault } from '@/types/database';
import type { VaultRole } from '@/types/vault-extensions';
import { buildEntryIdResolver, type VaultPublicationLink } from '@/lib/publicationAggregate';

export interface PaperCopy {
  /** The vault_publications row. */
  copyId: string;
  vaultId: string;
}

export interface PaperPlacement {
  /** The entry's id in "all papers": a library record, or a vault copy standing in for one. */
  entryId: string;
  /** Whether entryId is a library record (publications row) rather than a vault copy. */
  isLibraryRecord: boolean;
  copies: PaperCopy[];
}

export interface DeletionVault {
  vault: Pick<Vault, 'id' | 'name' | 'user_id'>;
  /** How many of the papers being deleted are in this vault. */
  paperCount: number;
  /** Owned by the user, or shared with them as editor: its copies can be deleted. */
  canDelete: boolean;
  /** Owned by someone else: deleting removes the paper for everyone in it. */
  shared: boolean;
}

/** Each paper's library record (if any) and its copies in the user's vaults. */
export function placePapers(
  papers: Pick<Publication, 'id'>[],
  allPublications: Publication[],
  links: VaultPublicationLink[],
): PaperPlacement[] {
  const entryId = buildEntryIdResolver(allPublications, links);
  const linkIds = new Set(links.map((link) => link.id));
  const copiesByEntry = new Map<string, PaperCopy[]>();
  for (const link of links) {
    const key = entryId(link.id);
    const list = copiesByEntry.get(key) ?? [];
    list.push({ copyId: link.id, vaultId: link.vault_id });
    copiesByEntry.set(key, list);
  }
  return papers.map((paper) => ({
    entryId: paper.id,
    isLibraryRecord: !linkIds.has(paper.id),
    copies: copiesByEntry.get(paper.id) ?? [],
  }));
}

/** The vaults the papers are in, with how many of them each holds and whether the user can delete there. */
export function deletionVaults(
  placements: PaperPlacement[],
  { userId, vaults, sharedVaultRoles }: { userId: string; vaults: Pick<Vault, 'id' | 'name' | 'user_id'>[]; sharedVaultRoles: Record<string, VaultRole> },
): DeletionVault[] {
  const byId = new Map(vaults.map((vault) => [vault.id, vault]));
  const counts = new Map<string, number>();
  for (const placement of placements) {
    for (const vaultId of new Set(placement.copies.map((copy) => copy.vaultId))) {
      counts.set(vaultId, (counts.get(vaultId) ?? 0) + 1);
    }
  }
  return [...counts]
    .flatMap(([vaultId, paperCount]) => {
      const vault = byId.get(vaultId);
      if (!vault) return [];
      const owned = vault.user_id === userId;
      const role = sharedVaultRoles[vaultId];
      return [{ vault, paperCount, canDelete: owned || role === 'editor' || role === 'owner', shared: !owned }];
    })
    .sort((a, b) => Number(b.canDelete) - Number(a.canDelete) || a.vault.name.localeCompare(b.vault.name));
}

export interface DeletionPlan {
  /** vault_publications rows to delete. */
  copyIds: string[];
  /** publications rows to delete: only where every copy the user can delete goes too. */
  libraryIds: string[];
  /** The "all papers" entries that disappear. */
  removedEntryIds: string[];
}

/**
 * The rows to delete for the chosen vaults. A paper's library record goes only when every copy the
 * user can delete goes with it: otherwise a kept copy would turn up in "all papers" as a paper of
 * its own. Copies in vaults the user can't delete from (shared as viewer) are someone else's and
 * don't hold the record back.
 */
export function planDeletion(placements: PaperPlacement[], chosenVaultIds: Set<string>, deletableVaultIds: Set<string>): DeletionPlan {
  const copyIds: string[] = [];
  const libraryIds: string[] = [];
  const removedEntryIds: string[] = [];
  for (const placement of placements) {
    const deletable = placement.copies.filter((copy) => deletableVaultIds.has(copy.vaultId));
    const chosen = deletable.filter((copy) => chosenVaultIds.has(copy.vaultId));
    copyIds.push(...chosen.map((copy) => copy.copyId));
    const everyCopyGoes = chosen.length === deletable.length;
    if (placement.isLibraryRecord) {
      if (everyCopyGoes) {
        libraryIds.push(placement.entryId);
        removedEntryIds.push(placement.entryId);
      }
    } else if (everyCopyGoes && chosen.length > 0) {
      // A vault-only paper: its entry goes once its last copy does.
      removedEntryIds.push(placement.entryId);
    }
  }
  return { copyIds, libraryIds, removedEntryIds };
}
