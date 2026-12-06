import { useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Publication, Tag, PublicationTag } from '@/types/database';
import * as paperWrites from '@/lib/paperWrites';
import { formatVaultPublication } from '@/lib/formatVaultPublication';
import type { VaultContentEdits } from '@/lib/vaultContentEdits';
import { showToast } from '@/lib/toast';

interface UseSharedVaultOperationsProps {
  vaultId: string | null;
  userId: string | null;
  canEdit: boolean;
  publications: Publication[];
  tags: Tag[];
  publicationTags: PublicationTag[];
  /** The vault content's named edits (useVaultContentActions). A rollback undoes only what its
   * operation changed, so other people's changes that arrived meanwhile stay. */
  edits: VaultContentEdits;
}

/**
 * Hook for managing shared vault operations with optimistic updates.
 * Provides methods for updating publications and tags that:
 * 1. Apply optimistic updates immediately to local state
 * 2. Persist changes to the database
 * 3. Rollback on error
 * 4. Allow realtime subscriptions to propagate changes to other clients
 */
export function useSharedVaultOperations({
  vaultId,
  userId,
  canEdit,
  publications,
  tags,
  publicationTags,
  edits,
}: UseSharedVaultOperationsProps) {
  
  /**
   * Generate a unique operation ID for tracking optimistic updates
   */
  const generateOperationId = () => `op_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  /**
   * Update a vault publication with optimistic update pattern
   */
  const updateVaultPublication = useCallback(async (
    publicationId: string,
    updates: Partial<Publication>,
    options: { silent?: boolean } = {}
  ): Promise<{ success: boolean; error?: Error }> => {
    if (!vaultId || !userId || !canEdit) {
      return { success: false, error: new Error('Not authorized to edit') };
    }

    // Apply optimistic update immediately
    const previousPublication = publications.find(p => p.id === publicationId);
    edits.updatePublication(publicationId, { ...updates, updated_at: new Date().toISOString() });

    try {
      // Persist to database
      const dataToSave = {
        ...updates,
        updated_at: new Date().toISOString(),
        updated_by: userId, // Track who made the update
      };

      // Remove fields that shouldn't be sent to vault_publications
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (dataToSave as any).id;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (dataToSave as any).user_id;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (dataToSave as any).created_at;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (dataToSave as any).original_publication_id;

      // One transaction: this copy, and its bibliographic fields synced to the paper's canonical
      // record and other copies, as far as the database's sync rule allows (#260). The browser used
      // to send those as separate writes it didn't wait for, so a failure went unnoticed.
      await paperWrites.updateVaultPublication(supabase, publicationId, dataToSave);

      if (!options.silent) {
        showToast({ title: 'paper_updated ✨' });
      }

      return { success: true };
    } catch (error) {
      // Roll back only the paper this call touched: others may have changed and saved since
      // (e.g. the sibling patches of a vault health check batch apply).
      if (previousPublication) edits.replacePublication(publicationId, previousPublication);

      if (!options.silent) {
        showToast({
          title: 'error_saving_paper',
          description: (error as Error).message,
          severity: 'error',
        });
      }

      return { success: false, error: error as Error };
    }
  }, [vaultId, userId, canEdit, publications, edits]);

  /**
   * Updates many papers at once (the vault health check's apply): the same write as
   * updateVaultPublication, several at a time, with progress, and the page's state updated once at
   * the end instead of once per paper. Optimistic per-paper updates re-rendered the whole vault for
   * every paper, which froze the page on a large batch. A failed paper is reported, and the rest still
   * go through.
   */
  const updateVaultPublications = useCallback(async (
    patches: { publicationId: string; patch: Partial<Publication> }[],
    options: { onProgress?: (done: number, total: number) => void; concurrency?: number } = {},
  ): Promise<{ succeeded: string[]; failed: { publicationId: string; error: Error }[] }> => {
    if (!vaultId || !userId || !canEdit) {
      return { succeeded: [], failed: patches.map(({ publicationId }) => ({ publicationId, error: new Error('Not authorized to edit') })) };
    }
    const succeeded: { id: string; patch: Partial<Publication> }[] = [];
    const failed: { publicationId: string; error: Error }[] = [];
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < patches.length) {
        const { publicationId, patch } = patches[next++];
        const updatedAt = new Date().toISOString();
        // Fields that aren't the paper's to change, as in updateVaultPublication.
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { id, user_id, created_at, original_publication_id, ...fields } = patch as Partial<Publication> & { original_publication_id?: string | null };
        try {
          await paperWrites.updateVaultPublication(supabase, publicationId, { ...fields, updated_at: updatedAt, updated_by: userId });
          succeeded.push({ id: publicationId, patch: { ...patch, updated_at: updatedAt } });
        } catch (error) {
          failed.push({ publicationId, error: error as Error });
        }
        done += 1;
        options.onProgress?.(done, patches.length);
      }
    };
    const workers = Math.max(1, Math.min(options.concurrency ?? 4, patches.length));
    await Promise.all(Array.from({ length: workers }, worker));
    if (succeeded.length > 0) edits.updatePublications(succeeded);
    return { succeeded: succeeded.map((s) => s.id), failed };
  }, [vaultId, userId, canEdit, edits]);

  /**
   * Update an existing tag with optimistic update
   */
  const updateTag = useCallback(async (
    tagId: string,
    updates: Partial<Tag>
  ): Promise<{ success: boolean; tag?: Tag; error?: Error }> => {
    if (!userId || !canEdit) {
      return { success: false, error: new Error('Not authorized to update tags') };
    }

    const existingTag = tags.find(t => t.id === tagId);

    if (!existingTag) {
      return { success: false, error: new Error('Tag not found') };
    }

    // Apply optimistic update
    const optimisticTag: Tag = { ...existingTag, ...updates };
    edits.replaceTag(tagId, optimisticTag);

    try {
      const { data, error } = await supabase
        .from('tags')
        .update(updates)
        .eq('id', tagId)
        .select()
        .single();

      if (error) throw error;

      // Update with real data from database
      edits.replaceTag(tagId, data as Tag);

      return { success: true, tag: data as Tag };
    } catch (error) {
      // Rollback optimistic update on error
      edits.replaceTag(tagId, existingTag);

      showToast({
        title: 'error_updating_tag',
        description: (error as Error).message,
        severity: 'error',
      });

      return { success: false, error: error as Error };
    }
  }, [userId, canEdit, tags, edits]);

  /**
   * Delete a tag with optimistic update
   */
  const deleteTag = useCallback(async (
    tagId: string
  ): Promise<{ success: boolean; error?: Error }> => {
    if (!userId || !canEdit) {
      return { success: false, error: new Error('Not authorized to delete tags') };
    }

    // Apply optimistic update - remove tag and its children
    const tagIdsToRemove = new Set<string>();
    const collectChildTags = (parentId: string) => {
      tagIdsToRemove.add(parentId);
      tags.filter(t => t.parent_id === parentId).forEach(t => collectChildTags(t.id));
    };
    collectChildTags(tagId);

    const removedTags = tags.filter(tag => tagIdsToRemove.has(tag.id));
    const removedLinks = publicationTags.filter(pt => tagIdsToRemove.has(pt.tag_id));
    edits.removeTags([...tagIdsToRemove]);

    try {
      // Note: Child tags and publication_tags will be deleted via CASCADE
      const { error } = await supabase
        .from('tags')
        .delete()
        .eq('id', tagId);

      if (error) throw error;

      return { success: true };
    } catch (error) {
      // Rollback optimistic update on error
      edits.addTags(removedTags);
      edits.addPublicationTagLinks(removedLinks);

      showToast({
        title: 'error_deleting_tag',
        description: (error as Error).message,
        severity: 'error',
      });

      return { success: false, error: error as Error };
    }
  }, [userId, canEdit, tags, publicationTags, edits]);

  /**
   * Update publication tags with optimistic update
   */
  const updatePublicationTags = useCallback(async (
    publicationId: string,
    newTagIds: string[],
    options: { silent?: boolean } = {}
  ): Promise<{ success: boolean; error?: Error }> => {
    if (!vaultId || !userId || !canEdit) {
      return { success: false, error: new Error('Not authorized to update tags') };
    }

    const operationId = generateOperationId();

    // Get existing tag associations for this publication
    const existingTagIds = publicationTags
      .filter(pt => pt.vault_publication_id === publicationId || pt.publication_id === publicationId)
      .map(pt => pt.tag_id);

    // Calculate tags to add and remove
    const tagsToAdd = newTagIds.filter(id => !existingTagIds.includes(id));
    const tagsToRemove = existingTagIds.filter(id => !newTagIds.includes(id));
    const removedLinks = publicationTags.filter(pt =>
      (pt.vault_publication_id === publicationId || pt.publication_id === publicationId) &&
      tagsToRemove.includes(pt.tag_id));
    const tempLinks = tagsToAdd.map(tagId => ({
      id: `temp_${operationId}_${tagId}`,
      publication_id: null,
      vault_publication_id: publicationId,
      tag_id: tagId,
    })) as PublicationTag[];

    // Apply optimistic update
    edits.removePublicationTagLinks(removedLinks.map(link => link.id));
    edits.addPublicationTagLinks(tempLinks);

    try {
      // Validate that all tag IDs belong to this vault, or are one of the
      // signed-in user's own personal (vault_id IS NULL) tags -- VaultContentContext's
      // `tags` now surfaces both kinds (issue #233), so a paper that already
      // carries a personal tag must still pass this check on any edit that
      // resubmits the full tag set, not just the vault-scoped ones being
      // added/removed.
      if (newTagIds.length > 0) {
        const [vaultScopedRes, userScopedRes] = await Promise.all([
          supabase.from('tags').select('id').in('id', newTagIds).eq('vault_id', vaultId),
          supabase.from('tags').select('id').in('id', newTagIds).eq('user_id', userId).is('vault_id', null),
        ]);
        if (vaultScopedRes.error) throw vaultScopedRes.error;
        if (userScopedRes.error) throw userScopedRes.error;

        const validTagIds = new Set([
          ...(vaultScopedRes.data?.map(tag => tag.id) || []),
          ...(userScopedRes.data?.map(tag => tag.id) || []),
        ]);
        const invalidTags = newTagIds.filter(id => !validTagIds.has(id));

        if (invalidTags.length > 0) {
          throw new Error('Some tags do not belong to this vault');
        }
      }

      // Delete removed tags
      if (tagsToRemove.length > 0) {
        const { error: deleteError } = await supabase
          .from('publication_tags')
          .delete()
          .eq('vault_publication_id', publicationId)
          .in('tag_id', tagsToRemove);

        if (deleteError) throw deleteError;
      }

      // Insert new tags
      if (tagsToAdd.length > 0) {
        const { data: insertedTags, error: insertError } = await supabase
          .from('publication_tags')
          .insert(
            tagsToAdd.map(tagId => ({
              publication_id: null,
              vault_publication_id: publicationId,
              tag_id: tagId,
            }))
          )
          .select();

        if (insertError) throw insertError;

        // Replace temporary IDs with real ones
        if (insertedTags) {
          edits.removePublicationTagLinks(tempLinks.map(link => link.id));
          edits.addPublicationTagLinks(insertedTags as PublicationTag[]);
        }
      }

      if (!options.silent) {
        showToast({ title: 'tags_updated ✨' });
      }

      return { success: true };
    } catch (error) {
      // Rollback optimistic update on error
      edits.removePublicationTagLinks(tempLinks.map(link => link.id));
      edits.addPublicationTagLinks(removedLinks);

      if (!options.silent) {
        showToast({
          title: 'error_updating_tags',
          description: (error as Error).message,
          severity: 'error',
        });
      }

      return { success: false, error: error as Error };
    }
  }, [vaultId, userId, canEdit, publicationTags, edits]);

  /**
   * Create a new publication in the vault with optimistic update
   */
  const createVaultPublication = useCallback(async (
    data: Partial<Publication>,
    tagIds: string[] = [],
    options: { silent?: boolean } = {}
  ): Promise<{ success: boolean; publication?: Publication; error?: Error }> => {
    if (!vaultId || !userId || !canEdit) {
      return { success: false, error: new Error('Not authorized to create publications') };
    }

    const operationId = generateOperationId();
    const tempId = `temp_${operationId}`;

    // The placeholder goes through the same mapping as the row that replaces it.
    const now = new Date().toISOString();
    const optimisticPublication = formatVaultPublication({
      ...data,
      id: tempId,
      created_by: userId,
      title: data.title || '',
      created_at: now,
      updated_at: now,
    });

    // Apply optimistic update
    edits.addPublication(optimisticPublication);

    try {
      // The canonical record, this vault's copy and its tag links, in one transaction (#260). They
      // were three writes; a failure after the first left a canonical record without a copy, and
      // a failed tag insert was ignored while the page showed made-up links.
      const { publication: vaultPub, publication_tags: links } = await paperWrites.createVaultPublication(
        supabase,
        vaultId,
        { ...data, title: data.title || '' },
        tagIds,
      );

      // The full row, including original_publication_id and the section/featured fields. A
      // hand-built copy used to drop them, so the first edit in the same session found no
      // canonical id and skipped updating the canonical copy.
      const finalPublication = formatVaultPublication(vaultPub);

      // Replace temporary publication with real one
      // Also filter out any duplicates that might have been added by realtime
      edits.replacePublication(tempId, finalPublication);
      if (links.length > 0) edits.addPublicationTagLinks(links);

      if (!options.silent) showToast({ title: 'paper_added ✨' });

      return { success: true, publication: finalPublication };
    } catch (error) {
      // Rollback optimistic update on error
      edits.removePublications([tempId]);

      if (!options.silent) {
        showToast({
          title: 'error_creating_paper',
          description: (error as Error).message,
          severity: 'error',
        });
      }

      return { success: false, error: error as Error };
    }
  }, [vaultId, userId, canEdit, edits]);

  return {
    // Publication operations
    updateVaultPublication,
    updateVaultPublications,
    createVaultPublication,
    
    // Tag operations
    updateTag,
    deleteTag,
    
    // Publication tag operations
    updatePublicationTags,
  };
}
