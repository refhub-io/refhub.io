import { useCallback, useMemo } from 'react';
import type { User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Publication, Tag } from '@/types/database';
import { generateBibtexKey } from '@/lib/bibtex';
import { clearVaultContentSnapshot } from '@/lib/vaultContentCache';
import type { SSPaper } from '@/lib/semanticScholar';
import type { RelationshipSuggestion } from '@/lib/relationshipSuggestions';
import { showToast } from '@/lib/toast';
import { useVaultContent, useVaultContentActions } from '@/contexts/VaultContentContext';
import { useSharedVaultOperations } from '@/hooks/useSharedVaultOperations';
import { useSavePublication, type PaperWriter } from '@/hooks/useSavePublication';
import { usePublicationSync } from '@/hooks/usePublicationSync';
import { useTagActions } from '@/hooks/useTagActions';
import type { DeletePapersResult, usePaperActions } from '@/hooks/usePaperActions';

interface UseVaultPaperHandlersOptions {
  user: User | null;
  vaultId: string | undefined;
  canEdit: boolean;
  /** The paper open in the edit dialog: a save, and a sync applied to it, update it. */
  editingPublication: Publication | null;
  setEditingPublication: React.Dispatch<React.SetStateAction<Publication | null>>;
  paperActions: ReturnType<typeof usePaperActions>;
  /** Some papers couldn't be removed: the page reloads its view of the vault. */
  onRemoveFailed: () => void;
}

/**
 * What the vault page does to its papers and tags (#266, from VaultDetail): reading state, saves,
 * creating papers (by hand, from Semantic Scholar, by import), relationship suggestions, sync and
 * health-check patches, removals, and tag edits. Each writes through the shared vault operations,
 * which update the page at once and put it back on failure, and records the vault's last activity.
 */
export function useVaultPaperHandlers({
  user, vaultId, canEdit, editingPublication, setEditingPublication, paperActions, onRemoveFailed,
}: UseVaultPaperHandlersOptions) {
  const queryClient = useQueryClient();
  const { publications, tags, publicationTags, pdfAssetsMap } = useVaultContent();
  const contentActions = useVaultContentActions();
  const { updateLastActivity, updatePdfAsset, removePublications, addTags } = contentActions;

  // The shared vault operations: optimistic updates, rolled back on failure.
  const sharedVaultOps = useSharedVaultOperations({
    vaultId: vaultId || null,
    userId: user?.id || null,
    canEdit,
    publications,
    tags,
    publicationTags,
    edits: contentActions,
  });

  // Silent: a change shows for itself. A failure is put back by the operation and reported here.
  const handleUpdateReadingState = useCallback(async (
    pub: Publication,
    patch: Partial<Pick<Publication, 'reading_state' | 'important'>>,
  ) => {
    const result = await sharedVaultOps.updateVaultPublication(pub.id, patch, { silent: true });
    if (!result.success) {
      showToast({
        title: 'error_updating_paper',
        description: result.error?.message,
        severity: 'error',
        source: null,
      });
    }
  }, [sharedVaultOps]);

  // The vault page writes this vault's copy through the shared operations, which update the page
  // at once and put it back on failure. Silent: the save reports the outcome.
  const paperWriter = useMemo<PaperWriter>(() => ({
    fields: async (pub, data) => {
      const result = await sharedVaultOps.updateVaultPublication(pub.id, data, { silent: true });
      if (!result.success) throw result.error ?? new Error('refhub could not save this paper.');
      return data;
    },
    tags: async (pub, tagIds) => {
      const result = await sharedVaultOps.updatePublicationTags(pub.id, tagIds, { silent: true });
      if (!result.success) throw result.error ?? new Error('refhub could not save the tags.');
    },
    pdf: (pub, url) => updatePdfAsset(pub.id, url),
  }), [sharedVaultOps, updatePdfAsset]);

  const handleSavePublication = useSavePublication({
    userId: user?.id,
    canEdit: canEdit && !!vaultId,
    editingPublication,
    setEditingPublication,
    pdfUrlOf: (pub) => pdfAssetsMap[pub.id],
    write: paperWriter,
    onSaved: (_pub, { isAutoSave }) => {
      if (!isAutoSave && user) updateLastActivity('publication_updated', user.id);
    },
  });

  // Silent, and throws on failure: the add dialog reports the outcome, and keeps the form when it fails.
  const handleManualCreate = async (pub: Partial<Publication>, _targetVaultId?: string | null): Promise<string | null> => {
    if (!user || !canEdit) throw new Error('You can’t add papers to this vault.');
    const dataToSave = {
      ...pub,
      bibtex_key: pub.bibtex_key || generateBibtexKey(pub as Publication),
    };
    const result = await sharedVaultOps.createVaultPublication(dataToSave, [], { silent: true });
    if (!result.success || !result.publication) throw result.error ?? new Error('refhub could not create this paper.');
    updateLastActivity('publication_added', user.id);
    return result.publication.id;
  };

  const handleAddSSPaper = async (
    paper: SSPaper,
    tab: 'references' | 'citations' | 'related',
    sourcePublicationIds: string[]
  ) => {
    if (!canEdit || !user) return;
    const pubData: Partial<Publication> = {
      title: paper.title,
      authors: paper.authors.map((a) => a.name),
      year: paper.year,
      doi: paper.externalIds?.DOI ?? null,
      url: paper.externalIds?.DOI ? `https://doi.org/${paper.externalIds.DOI}` : null,
      publication_type: 'article',
      journal: null,
      volume: null,
      issue: null,
      pages: null,
      abstract: paper.abstract,
      pdf_url: paper.openAccessPdfUrl,
      bibtex_key: null,
      notes: null,
      booktitle: null,
      chapter: null,
      edition: null,
    };
    const result = await sharedVaultOps.createVaultPublication(pubData);
    if (!result.success || !result.publication) {
      throw result.error || new Error('failed to add paper');
    }

    // Auto-create citation links for references and citations tabs
    if (tab !== 'related' && sourcePublicationIds.length > 0) {
      const newPubId = result.publication.id;
      const relations = sourcePublicationIds.map((sourceId) => ({
        // references tab: source paper cites the new paper (source → new)
        // citations tab:  new paper cites the source paper (new → source)
        publication_id: tab === 'references' ? sourceId : newPubId,
        related_publication_id: tab === 'references' ? newPubId : sourceId,
        relation_type: 'cites',
        created_by: user.id,
      }));
      await supabase.from('publication_relations').insert(relations);
    }
    return { id: result.publication.id, title: result.publication.title };
  };

  // A relationship suggested in the augment dialog (#309): the `cites` relation it describes.
  const handleApproveAugmentSuggestion = async (suggestion: RelationshipSuggestion): Promise<boolean> => {
    if (!canEdit || !user) return false;
    const { error } = await supabase.from('publication_relations').insert({
      publication_id: suggestion.sourcePublicationId,
      related_publication_id: suggestion.targetPublicationId,
      relation_type: 'cites',
      created_by: user.id,
    });
    if (error) {
      showToast({ title: 'Could not add the relationship', description: error.message, severity: 'error', source: null });
      return false;
    }
    return true;
  };

  const handleBulkImport = async (publicationsToImport: Partial<Publication>[], targetVaultId?: string | null): Promise<string[]> => {
    const ids = await paperActions.importPapers(publicationsToImport, targetVaultId);
    // The new copies arrive through the realtime subscription, not from here, so they aren't listed twice.
    updateLastActivity('publication_added', user?.id || null);
    return ids;
  };

  // Silent: the sync hook shows the outcome, so a failure gets one toast, not two.
  const writeSyncPatch = useCallback(async (publicationId: string, patch: Partial<Publication>) => {
    const result = await sharedVaultOps.updateVaultPublication(publicationId, patch, { silent: true });
    if (!result.success) throw result.error ?? new Error('refhub could not save the selected fields.');
  }, [sharedVaultOps]);
  const afterSyncApplied = useCallback((publicationId: string, patch: Partial<Publication>) => {
    // Keep the edit dialog form in sync with the applied changes
    setEditingPublication(prev => (prev?.id === publicationId ? { ...prev, ...patch } as Publication : prev));
    updateLastActivity('publication_updated', user?.id || null);
  }, [updateLastActivity, user?.id, setEditingPublication]);
  const sync = usePublicationSync({ writePatch: writeSyncPatch, onApplied: afterSyncApplied, canEdit });

  const handleApplyHealthCheckDiffs = useCallback(async (
    patches: { publicationId: string; patch: Partial<Publication> }[],
    onProgress?: (done: number, total: number) => void,
  ) => {
    // Two distinct early exits, deliberately handled differently:
    // - no edit rights should never reach here (the dialog is gated on `canEdit`),
    //   so fail loud rather than resolving and letting the dialog claim success.
    if (!canEdit) {
      throw new Error('Not authorized to apply vault health check updates');
    }
    // - an empty patch list is a legitimate no-op ("nothing selected"), not a
    //   failure, so resolve normally and let the dialog finish.
    if (patches.length === 0) return;

    // Several at a time, with progress, and the page updated once at the end: one paper at a time,
    // each re-rendering the vault, froze the page on a large vault's 2,000 changes.
    const { succeeded, failed } = await sharedVaultOps.updateVaultPublications(patches, { onProgress });

    if (failed.length > 0) {
      showToast({
        title: `${failed.length} of ${patches.length} update${patches.length === 1 ? '' : 's'} failed`,
        description: failed[0].error?.message || 'refhub could not save some of the selected fields. Review the report and try again.',
        severity: 'error',
        source: null,
      });
      if (succeeded.length > 0) updateLastActivity('publication_updated', user?.id || null);
      // Reject so the dialog reverts from 'applying' to 'review' and preserves the user's selections.
      throw new Error('Some vault health check updates failed to apply');
    }

    showToast({
      title: `${patches.length} publication${patches.length === 1 ? '' : 's'} updated`,
      description: 'Vault health check changes applied.',
      source: null,
    });
    updateLastActivity('publication_updated', user?.id || null);
  }, [canEdit, sharedVaultOps, updateLastActivity, user?.id]);

  const afterPapersRemoved = ({ deleted, failed }: DeletePapersResult) => {
    if (deleted.length > 0) {
      removePublications(deleted);
      if (vaultId) clearVaultContentSnapshot(queryClient, vaultId);
      updateLastActivity('publication_removed', user?.id || null);
    }
    if (failed) onRemoveFailed();
  };


  /** Removes papers from this vault, then drops them from the page (or reloads it if some failed). */
  const removePapers = async (papers: Publication[]) => {
    afterPapersRemoved(await paperActions.deletePapers(papers));
  };

  // New tags in this vault. addTags is a no-op if realtime delivered the tag first.
  const addCreatedTag = useCallback((tag: Tag) => addTags([tag]), [addTags]);
  const { createTag: handleCreateTag } = useTagActions({
    userId: user?.id,
    vaultId: vaultId ?? null,
    canEdit: canEdit && !!vaultId,
    tags,
    onCreated: addCreatedTag,
  });

  const handleUpdateTag = async (tagId: string, updates: Partial<Tag>): Promise<Tag | null> => {
    if (!user || !canEdit) return null; // Only allow updating tags if user has edit permission

    const result = await sharedVaultOps.updateTag(tagId, updates);
    if (result.success && result.tag) {
      showToast({
        title: 'Tag updated ✨',
        description: `Tag renamed to "${result.tag.name}"`,
      });
      return result.tag;
    }
    return null;
  };

  const handleDeleteTag = async (tagId: string): Promise<{ success: boolean; error?: Error }> => {
    if (!user || !canEdit) {
      return { success: false, error: new Error('Not authorized to delete tags') };
    }

    const result = await sharedVaultOps.deleteTag(tagId);
    if (result.success) {
      showToast({
        title: 'Tag deleted 🗑️',
        description: 'Tag removed from vault',
      });
    }
    return result;
  };

  return {
    handleUpdateReadingState,
    handleSavePublication,
    handleManualCreate,
    handleAddSSPaper,
    handleApproveAugmentSuggestion,
    handleBulkImport,
    sync,
    handleApplyHealthCheckDiffs,
    removePapers,
    handleCreateTag,
    handleUpdateTag,
    handleDeleteTag,
  };
}
