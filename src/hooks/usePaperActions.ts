import type { DeletionPlan, PaperPlacement } from '@/lib/paperDeletion';
import { useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { showToast } from '@/lib/toast';
import { buildVaultPublicationCopyPayload } from '@/lib/vaultPublicationAttribution';
import { BIBLIOGRAPHIC_FIELDS } from '@/lib/publicationSync';
import { createVaultPublication } from '@/lib/paperWrites';
import type { Publication } from '@/types/database';

type VaultPublicationRow = Database['public']['Tables']['vault_publications']['Row'];
type PublicationRow = Database['public']['Tables']['publications']['Row'];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export interface UsePaperActionsOptions {
  userId: string | null | undefined;
  /**
   * The vault page's vault, or null on the library. On a vault page, deleting removes papers
   * from this vault only, and an import with no target vault goes into it.
   */
  vaultId?: string | null;
  /**
   * Whether the user may edit the current page's papers. False makes importing and deleting no-ops.
   * Copying into other vaults still works (#339): the target vault's rights are what count, and a
   * copy made from a page you can only view is a new paper of your own.
   */
  canEdit?: boolean;
  /** The papers on the page: the richest source for a paper's details when copying it to a vault. */
  publications: Publication[];
  /** Called once papers were copied into vaults, to refresh whatever lists show vault membership. */
  onAddedToVaults?: () => void | Promise<void>;
}

export interface DeletePapersResult {
  /** The ids that were deleted (or removed from the vault). */
  deleted: string[];
  /** True when the delete failed outright, so the page's list may be out of step and should reload. */
  failed: boolean;
}

/**
 * Importing papers, adding them to vaults and deleting them, with their feedback, for the library
 * and the vault page. A paper on either page may be listed under a vault copy's id (every paper on a
 * vault page, and on the library a paper whose own record the user can't read), so each action
 * looks up which table the id belongs to first.
 */
export function usePaperActions({
  userId,
  vaultId = null,
  canEdit = true,
  publications,
  onAddedToVaults,
}: UsePaperActionsOptions) {
  /**
   * Inserts the papers into the library and, with a target vault, copies them into it. Returns the
   * new library ids. Throws on failure, without a toast: the import dialog shows the error and
   * keeps what the user entered. `onInserted` runs as soon as the library rows exist.
   */
  const importPapers = useCallback(async (
    papers: Partial<Publication>[],
    targetVaultId?: string | null,
    { onInserted }: { onInserted?: (inserted: Publication[]) => void } = {},
  ): Promise<string[]> => {
    if (!userId || !canEdit) throw new Error('You can’t add papers here.');
    if (papers.length === 0) throw new Error('Select at least one paper to import.');

    // On a vault page an import always lands in a vault: the chosen one, or this one.
    const effectiveVaultId = targetVaultId || vaultId;

    const { data: inserted, error } = await supabase
      .from('publications')
      .insert(papers.map((pub) => ({ ...pub, user_id: userId, authors: pub.authors || [] })) as Omit<Publication, 'id' | 'created_at' | 'updated_at'>[])
      .select();
    if (error) throw error;

    const rows = (inserted ?? []) as Publication[];
    onInserted?.(rows);

    if (effectiveVaultId) {
      // A failed copy used to leave the library row behind while the caller reported success
      // (#260's import fix); the copy's id is resolved later by (vault_id, original_publication_id).
      for (const pub of rows) {
        const { error: copyError } = await supabase.rpc('copy_publication_to_vault', {
          pub_id: pub.id,
          target_vault_id: effectiveVaultId,
          user_id: userId,
        });
        if (copyError) throw copyError;
      }
    }

    return rows.map((pub) => pub.id);
  }, [userId, canEdit, vaultId]);

  /** Copies one paper into each vault it isn't in yet. Returns how many copies were made. */
  const copyIntoVaults = useCallback(async (publicationId: string, vaultIds: string[]): Promise<number> => {
    if (!userId) throw new Error('Sign in to add papers to a vault.');

    // The id may be a vault copy's (on a vault page, or a stand-in on the library) or a library
    // paper's. A new copy tracks the library paper behind it, when there is one: a copy whose
    // library paper was deleted, or that never had one, has none to track.
    const { data: vaultCopy, error: copyLookupError } = await supabase
      .from('vault_publications')
      .select('*')
      .eq('id', publicationId)
      .maybeSingle();
    if (copyLookupError) throw copyLookupError;

    let originalId: string | null;
    let source: VaultPublicationRow | PublicationRow;
    if (vaultCopy) {
      originalId = vaultCopy.original_publication_id;
      source = vaultCopy;
    } else {
      const { data: libraryPaper, error: libraryLookupError } = await supabase
        .from('publications')
        .select('*')
        .eq('id', publicationId)
        .eq('user_id', userId)
        .maybeSingle();
      if (libraryLookupError) throw libraryLookupError;
      if (!libraryPaper) throw new Error('Publication not found');
      originalId = publicationId;
      source = libraryPaper;
    }

    // Bibliographic fields are the same everywhere, so copy them from the richest row at hand.
    // Notes and tags belong to each vault and aren't copied.
    const loaded = publications.find((p) => p.id === publicationId
      || (originalId !== null && (p.id === originalId
        || (p as Publication & { original_publication_id?: string | null }).original_publication_id === originalId)));
    const bestSource = vaultCopy || loaded || source;

    // From a page you can only view (a public vault, or one shared with you as viewer), the copy is
    // a new paper of your own: its bibliographic fields, nothing tied to the source owner's record
    // (#339). Already there means the same DOI, or the same title without one.
    if (!canEdit) {
      const data = Object.fromEntries(BIBLIOGRAPHIC_FIELDS
        .filter((field) => (bestSource as Record<string, unknown>)[field] !== undefined)
        .map((field) => [field, (bestSource as Record<string, unknown>)[field]]));
      let ownAdded = 0;
      for (const targetVaultId of vaultIds) {
        let existingQuery = supabase.from('vault_publications').select('id').eq('vault_id', targetVaultId);
        existingQuery = bestSource.doi ? existingQuery.eq('doi', bestSource.doi) : existingQuery.eq('title', bestSource.title);
        const { data: existing, error: existingError } = await existingQuery.limit(1);
        if (existingError) throw existingError;
        if (existing && existing.length > 0) continue;
        await createVaultPublication(supabase, targetVaultId, data);
        ownAdded += 1;
      }
      return ownAdded;
    }

    let added = 0;
    for (const targetVaultId of vaultIds) {
      // Already there: a copy of the same library paper. Without one, the same DOI, or title.
      let existingQuery = supabase.from('vault_publications').select('id').eq('vault_id', targetVaultId);
      if (originalId) {
        existingQuery = existingQuery.or(`original_publication_id.eq.${originalId},id.eq.${publicationId}`);
      } else if (source.doi) {
        existingQuery = existingQuery.eq('doi', source.doi);
      } else {
        existingQuery = existingQuery.eq('title', source.title);
      }
      const { data: existing, error: existingError } = await existingQuery.limit(1);
      if (existingError) throw existingError;
      if (existing && existing.length > 0) continue;

      // Set explicitly: the payload builder falls back to the source row's own id, which for a
      // vault copy isn't a library paper and fails the foreign key.
      const { error: insertError } = await supabase
        .from('vault_publications')
        .insert({
          ...buildVaultPublicationCopyPayload(bestSource, targetVaultId, userId, undefined, { originalPublicationId: originalId }),
          original_publication_id: originalId,
        });
      if (insertError) throw insertError;
      added += 1;
    }
    return added;
  }, [userId, canEdit, publications]);

  /** Adds one paper to some vaults, from its dialog or the library picker. Shows an error and rethrows it. */
  const addToVaults = useCallback(async (publicationId: string, vaultIds: string[]) => {
    if (!userId) return;
    try {
      const added = await copyIntoVaults(publicationId, vaultIds);
      if (added === 0) {
        showToast({
          title: vaultIds.length === 1 ? 'Already in that vault' : 'Already in those vaults',
          severity: 'warning',
          source: null,
        });
      } else {
        showToast({ title: `Added to ${plural(added, 'vault')} ✨`, severity: 'success', source: null });
      }
      await onAddedToVaults?.();
    } catch (error) {
      showToast({ title: 'Error adding paper', description: (error as Error).message, severity: 'error' });
      throw error;
    }
  }, [userId, copyIntoVaults, onAddedToVaults]);

  /** Adds papers dropped on a sidebar vault: one toast and one refresh for the whole drop. */
  const addPapersToVault = useCallback(async (publicationIds: string[], targetVaultId: string) => {
    if (!userId) return;
    let added = 0;
    try {
      for (const id of publicationIds) added += await copyIntoVaults(id, [targetVaultId]);
    } catch (error) {
      showToast({
        title: added > 0 ? `Added ${plural(added, 'paper')}, then stopped` : 'Error adding paper',
        description: (error as Error).message,
        severity: 'error',
        source: null,
      });
      await onAddedToVaults?.();
      throw error;
    }
    const skipped = publicationIds.length - added;
    if (added === 0) {
      showToast({
        title: publicationIds.length === 1 ? 'Already in that vault' : 'All already in that vault',
        severity: 'warning',
        source: null,
      });
      return;
    }
    showToast({
      title: `Added ${plural(added, 'paper')} to the vault ✨`,
      description: skipped > 0 ? `${skipped} ${skipped === 1 ? 'was' : 'were'} already in it.` : undefined,
      // Explicit: without it, "already" in the description reads as a warning.
      severity: 'success',
      source: null,
    });
    await onAddedToVaults?.();
  }, [userId, copyIntoVaults, onAddedToVaults]);

  /**
   * Deletes papers: on the library, the rows they're listed under; on a vault page, this vault's
   * copies only, never a library paper. Reports how many went, from the rows actually deleted, since
   * row-level security turns a forbidden delete into one that deletes nothing.
   */
  const deletePapers = useCallback(async (papers: Pick<Publication, 'id' | 'title'>[]): Promise<DeletePapersResult> => {
    if (!userId || !canEdit || papers.length === 0) return { deleted: [], failed: false };
    const ids = papers.map((p) => p.id);
    const inVault = !!vaultId;
    const verb = inVault ? 'removed' : 'deleted';
    const noun = papers.length === 1 ? 'paper' : 'papers';

    try {
      let copyLookup = supabase.from('vault_publications').select('id').in('id', ids);
      if (vaultId) copyLookup = copyLookup.eq('vault_id', vaultId);
      const { data: copies, error: lookupError } = await copyLookup;
      if (lookupError) throw lookupError;

      const copyIds = (copies ?? []).map((row: { id: string }) => row.id);
      const libraryIds = inVault ? [] : ids.filter((id) => !copyIds.includes(id));
      const deleted: string[] = [];

      if (copyIds.length > 0) {
        let copyDelete = supabase.from('vault_publications').delete().in('id', copyIds);
        if (vaultId) copyDelete = copyDelete.eq('vault_id', vaultId);
        const { data, error } = await copyDelete.select('id');
        if (error) throw error;
        deleted.push(...(data ?? []).map((row: { id: string }) => row.id));
      }
      if (libraryIds.length > 0) {
        const { data, error } = await supabase.from('publications').delete().in('id', libraryIds).select('id');
        if (error) throw error;
        deleted.push(...(data ?? []).map((row: { id: string }) => row.id));
      }

      const missed = ids.length - deleted.length;
      if (deleted.length === 0) {
        showToast({
          title: `Could not ${inVault ? 'remove' : 'delete'} ${noun}`,
          description: `The ${noun} could not be ${verb}. You may not have permission.`,
          severity: 'error',
          source: null,
        });
      } else if (missed > 0) {
        showToast({
          title: `${deleted.length} of ${plural(ids.length, 'paper')} ${verb}`,
          description: `The other ${missed} could not be ${verb}. You may not have permission.`,
          severity: 'error',
          source: null,
        });
      } else if (inVault) {
        showToast({
          title: papers.length === 1 ? 'Paper removed from vault' : `${plural(ids.length, 'paper')} removed from vault`,
          description: papers.length === 1
            ? (papers[0].title ? `Removed “${papers[0].title}” from this vault.` : 'The selected paper was removed from this vault.')
            : undefined,
          source: null,
        });
      } else {
        showToast({ title: papers.length === 1 ? 'Paper deleted' : `${plural(ids.length, 'paper')} deleted`, source: null });
      }
      return { deleted, failed: false };
    } catch (error) {
      const denied = (error as { code?: string }).code === '42501';
      showToast({
        title: `Could not ${inVault ? 'remove' : 'delete'} ${noun}`,
        description: denied
          ? `You do not have permission to ${inVault ? 'remove papers from this vault. Ask the vault owner for editor access.' : 'delete this paper.'}`
          : (error as Error).message || `refhub could not ${inVault ? 'remove' : 'delete'} the selected ${noun}. Refresh and try again.`,
        severity: 'error',
        source: null,
      });
      return { deleted: [], failed: true };
    }
  }, [userId, canEdit, vaultId]);

  /**
   * Carries out a deletion planned in "all papers" (planDeletion, #338): the vault copies first,
   * then the library records, but only those whose copies all went. A failure part-way leaves a
   * paper in fewer vaults, never as copies without their record. Returns the "all papers" entries
   * removed and the copies deleted, for the page to update its lists.
   */
  const deletePlanned = useCallback(async (
    plan: DeletionPlan,
    placements: PaperPlacement[],
  ): Promise<{ removedEntryIds: string[]; deletedCopyIds: string[]; failed: boolean }> => {
    if (!userId || !canEdit) return { removedEntryIds: [], deletedCopyIds: [], failed: false };
    const paperCount = placements.length;
    const noun = paperCount === 1 ? 'paper' : 'papers';
    try {
      let deletedCopyIds: string[] = [];
      if (plan.copyIds.length > 0) {
        const { data, error } = await supabase.from('vault_publications').delete().in('id', plan.copyIds).select('id');
        if (error) throw error;
        deletedCopyIds = (data ?? []).map((row: { id: string }) => row.id);
      }
      const gone = new Set(deletedCopyIds);
      const planned = new Set(plan.copyIds);
      // A library record goes only if every copy planned for it went.
      const libraryIds = plan.libraryIds.filter((id) => {
        const placement = placements.find((p) => p.entryId === id);
        return (placement?.copies ?? []).every((copy) => !planned.has(copy.copyId) || gone.has(copy.copyId));
      });
      let deletedLibraryIds: string[] = [];
      if (libraryIds.length > 0) {
        const { data, error } = await supabase.from('publications').delete().in('id', libraryIds).select('id');
        if (error) throw error;
        deletedLibraryIds = (data ?? []).map((row: { id: string }) => row.id);
      }
      const removedEntryIds = plan.removedEntryIds.filter((id) => deletedLibraryIds.includes(id) || placements.find((p) => p.entryId === id)?.copies.every((copy) => !planned.has(copy.copyId) || gone.has(copy.copyId)));
      const incomplete = deletedCopyIds.length < plan.copyIds.length || deletedLibraryIds.length < plan.libraryIds.length;
      if (incomplete) {
        showToast({
          title: `Could not delete every copy`,
          description: `Some copies could not be deleted. You may not have permission in one of the vaults. The rest were deleted.`,
          severity: 'error',
          source: null,
        });
      } else if (plan.libraryIds.length > 0 || removedEntryIds.length === paperCount) {
        showToast({ title: paperCount === 1 ? 'Paper deleted everywhere' : `${plural(paperCount, 'paper')} deleted everywhere`, source: null });
      } else {
        showToast({ title: `${deletedCopyIds.length} ${deletedCopyIds.length === 1 ? 'copy' : 'copies'} removed`, description: `The ${noun} stay${paperCount === 1 ? 's' : ''} in your other vaults.`, source: null });
      }
      return { removedEntryIds, deletedCopyIds, failed: incomplete };
    } catch (error) {
      showToast({
        title: `Could not delete ${noun}`,
        description: (error as { code?: string }).code === '42501'
          ? 'You do not have permission to delete one of these copies.'
          : (error as Error).message || `refhub could not delete the selected ${noun}. Refresh and try again.`,
        severity: 'error',
        source: null,
      });
      return { removedEntryIds: [], deletedCopyIds: [], failed: true };
    }
  }, [userId, canEdit]);

  return { importPapers, addToVaults, addPapersToVault, deletePapers, deletePlanned };
}
