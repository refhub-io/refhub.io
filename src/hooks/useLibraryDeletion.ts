import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { fetchCopyLinks } from '@/lib/libraryPaging';
import { deletionVaults, placePapers, planDeletion, type PaperPlacement } from '@/lib/paperDeletion';
import type { SharedPublicationInfo } from '@/lib/sharedPublications';
import { handleError, showToast } from '@/lib/toast';
import type { Publication, Vault } from '@/types/database';
import type { VaultRole } from '@/types/vault-extensions';
import type { usePaperActions } from '@/hooks/usePaperActions';

/**
 * Deleting from "all papers" (#338): from every vault the papers are in, unless the user unchecks
 * some. `ask` opens the confirmation for papers, leaving out those from vaults shared with the user
 * (they'd be deleted from someone else's vault) with a note saying so; the vaults each paper is in
 * are read as it opens. `confirm` deletes from the chosen vaults; `onDeleted` gets the "all papers"
 * entries that are gone, and `onChanged` follows any change, so the page can update or reload.
 */
export function useLibraryDeletion({
  userId, vaults, sharedVaultRoles, papers, copiesMap, sharedPublications, deletePlanned, onDeleted, onReload,
}: {
  userId: string | undefined;
  /** Owned and shared vaults, for the vaults' names and whether the user may delete from each. */
  vaults: Pick<Vault, 'id' | 'name' | 'user_id'>[];
  sharedVaultRoles: Record<string, VaultRole>;
  /** The loaded papers, and each one's vault copies. */
  papers: Publication[];
  copiesMap: Record<string, string[]>;
  sharedPublications: Record<string, SharedPublicationInfo>;
  deletePlanned: ReturnType<typeof usePaperActions>['deletePlanned'];
  /** Entries removed from "all papers" (some copies may have gone too). */
  onDeleted: (removedEntryIds: string[]) => void;
  /** A paper kept but in fewer vaults, or a failure part-way: reload the list. */
  onReload: () => void;
}) {
  const [pending, setPending] = useState<Publication[]>([]);
  // Where the papers are: their copies, and the vault each is in, read when the dialog opens.
  const [placements, setPlacements] = useState<PaperPlacement[] | null>(null);
  const sourceRef = useRef({ papers, copiesMap });
  sourceRef.current = { papers, copiesMap };

  useEffect(() => {
    setPlacements(null);
    if (pending.length === 0) return;
    let cancelled = false;
    const { papers: loaded, copiesMap: copies } = sourceRef.current;
    const copyIds = [...new Set(pending.flatMap((pub) => copies[pub.id] ?? []))];
    fetchCopyLinks(supabase, copyIds).then((links) => {
      if (!cancelled) setPlacements(placePapers(pending, loaded, links));
    }, (err) => {
      if (cancelled) return;
      handleError(err, 'finding the papers\' vaults');
      setPending([]);
    });
    return () => { cancelled = true; };
  }, [pending]);

  const pendingVaults = useMemo(
    () => (userId && placements ? deletionVaults(placements, { userId, vaults, sharedVaultRoles }) : []),
    [placements, userId, vaults, sharedVaultRoles],
  );

  /** Asks to delete papers; shared papers are left out, with a note. */
  const ask = useCallback((pubs: Publication[]) => {
    const shared = pubs.filter((pub) => sharedPublications[pub.id]);
    if (shared.length > 0) {
      const vaultNames = [...new Set(shared.flatMap((pub) => sharedPublications[pub.id]?.vaultNames ?? []))];
      showToast({
        title: shared.length === 1 ? 'Shared paper not deleted' : `${shared.length} shared papers not deleted`,
        description: `${shared.length === 1 ? "It's" : "They're"} in ${vaultNames.join(', ') || 'a vault'} shared with you. Remove ${shared.length === 1 ? 'it' : 'them'} from that vault instead.`,
        source: null,
      });
    }
    const deletable = pubs.filter((pub) => !sharedPublications[pub.id]);
    if (deletable.length > 0) setPending(deletable);
  }, [sharedPublications]);

  const cancel = useCallback(() => setPending([]), []);

  const confirm = useCallback(async (chosenVaultIds: Set<string>) => {
    const deletable = new Set(pendingVaults.filter((v) => v.canDelete).map((v) => v.vault.id));
    const placed = placements ?? [];
    const plan = planDeletion(placed, chosenVaultIds, deletable);
    setPending([]);
    const { removedEntryIds, deletedCopyIds, failed } = await deletePlanned(plan, placed);
    if (removedEntryIds.length > 0 || deletedCopyIds.length > 0) onDeleted(removedEntryIds);
    // A paper that lost some of its copies but stays shows different vaults and tags: reload.
    const keptButChanged = placed.some((place) => !removedEntryIds.includes(place.entryId)
      && place.copies.some((copy) => deletedCopyIds.includes(copy.copyId)));
    if (failed || keptButChanged) onReload();
  }, [pendingVaults, placements, deletePlanned, onDeleted, onReload]);

  return { pending, ready: pending.length > 0 && placements != null, pendingVaults, ask, cancel, confirm };
}
