import { useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { showToast } from '@/lib/toast';
import { randomTagColor } from '@/lib/tagColors';
import type { Tag } from '@/types/database';

interface UseTagActionsOptions {
  userId: string | null | undefined;
  /** The vault new tags belong to; null for the user's personal tags (the dashboard). */
  vaultId: string | null;
  /** False makes createTag a no-op, as for vault viewers. */
  canEdit?: boolean;
  /** The tags already loaded, for the duplicate check and a parent's colour. */
  tags: Tag[];
  /** Adds the created tag to the page's state. Realtime may have delivered it already. */
  onCreated: (tag: Tag) => void;
}

/**
 * Tag actions shared by the dashboard (personal tags) and the vault page (the vault's tags).
 * A duplicate name returns null: callers recolour (the tag manager) or toggle (the tag picker)
 * whatever tag they get back, so handing back the existing tag would change it.
 */
export function useTagActions({ userId, vaultId, canEdit = true, tags, onCreated }: UseTagActionsOptions) {
  const createTag = useCallback(async (name: string, parentId?: string): Promise<Tag | null> => {
    if (!userId || !canEdit) return null;

    const where = vaultId ? 'in this vault' : 'in your personal tags';
    const alreadyExists = () => {
      showToast({
        title: 'Tag already exists',
        description: `A tag with the name "${name}" already exists ${where}.`,
        severity: 'error',
      });
      return null;
    };

    try {
      // Same scope, any case. The tags loaded are the ones the user sees.
      const inScope = (t: Tag) => (vaultId ? t.vault_id === vaultId : !t.vault_id && t.user_id === userId);
      if (tags.some((t) => inScope(t) && t.name.toLowerCase() === name.toLowerCase())) return alreadyExists();

      // Personal tags have no unique constraint in the database (vault_id is NULL), so this
      // lookup is their only guard against a tag created elsewhere since the page loaded.
      if (!vaultId) {
        const { data: existing, error: lookupError } = await supabase
          .from('tags')
          .select('id')
          .eq('user_id', userId)
          .is('vault_id', null)
          .eq('name', name)
          .maybeSingle();
        if (lookupError) throw lookupError;
        if (existing) return alreadyExists();
      }

      // A child takes its parent's colour, for hue consistency
      const parent = parentId ? tags.find((t) => t.id === parentId) : undefined;
      const color = parent?.color ?? randomTagColor();

      const { data, error } = await supabase
        .from('tags')
        .insert({ name, color, user_id: userId, parent_id: parentId || null, ...(vaultId ? { vault_id: vaultId } : {}) })
        .select()
        .single();
      if (error) throw error;

      onCreated(data as Tag);
      return data as Tag;
    } catch (error) {
      // The database's unique constraint on a vault's tag names
      if ((error as { code?: string } | null)?.code === '23505') return alreadyExists();

      showToast({
        title: 'Could not create tag',
        description: (error as Error).message || 'refhub could not create this tag. Check the tag name and try again.',
        severity: 'error',
        source: null,
      });
      return null;
    }
  }, [userId, vaultId, canEdit, tags, onCreated]);

  return { createTag };
}
