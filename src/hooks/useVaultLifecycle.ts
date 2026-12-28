import { useCallback } from 'react';
import { vaultWrite } from '@/lib/tableRows';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useInvalidateVaults } from '@/hooks/useVaults';
import { showToast } from '@/lib/toast';
import type { Vault } from '@/types/database';

export type DeleteVaultResult = 'deleted' | 'has-forks' | 'failed';

const named = (vault: Pick<Vault, 'name'> | null | undefined, withName: (name: string) => string, without: string) =>
  vault?.name ? withName(vault.name) : without;

/**
 * Creating, editing, archiving and deleting a vault, with their feedback, for every page that
 * shows the vault dialog. Each refreshes the sidebar's vault list; what else changes on the page
 * (its own lists, navigation) is up to the caller.
 *
 * createVault and updateVault show an error and then rethrow it, because VaultDialog keeps
 * itself open only when onSave throws.
 */
export function useVaultLifecycle() {
  const { user } = useAuth();
  const userId = user?.id;
  const invalidateVaults = useInvalidateVaults();

  const saveFailed = useCallback((error: unknown): never => {
    // An update that matched no row: only the owner can write a vault, and the sidebar offers
    // settings for shared vaults too. PostgREST reports it as "Cannot coerce the result…".
    const notOwner = (error as { code?: string } | null)?.code === 'PGRST116';
    showToast({
      title: 'Could not save vault',
      description: notOwner
        ? "Only the vault's owner can change its settings."
        : (error as Error)?.message || 'refhub could not save this vault. Keep the dialog open, check the fields, and try again.',
      severity: 'error',
      source: null,
    });
    throw error;
  }, []);

  const createVault = useCallback(async (data: Partial<Vault>): Promise<Vault> => {
    try {
      if (!userId) throw new Error('Sign in to create a vault.');
      const name = data.name;
      if (!name?.trim()) throw new Error('Name the vault first.');
      const { data: created, error } = await supabase
        .from('vaults')
        .insert([{ ...vaultWrite(data), name, user_id: userId }])
        .select()
        .single();
      if (error) throw error;
      void invalidateVaults();
      showToast({
        title: 'Vault created ✨',
        description: named(created as Vault, (n) => `Created “${n}”.`, 'Your new vault is ready.'),
        source: null,
      });
      return created as Vault;
    } catch (error) {
      return saveFailed(error);
    }
  }, [userId, invalidateVaults, saveFailed]);

  const updateVault = useCallback(async (vaultId: string, data: Partial<Vault>): Promise<Vault> => {
    try {
      const { data: updated, error } = await supabase
        .from('vaults')
        .update(vaultWrite(data))
        .eq('id', vaultId)
        .select()
        .single();
      if (error) throw error;
      void invalidateVaults();
      showToast({
        title: 'Vault updated ✨',
        description: named(updated as Vault, (n) => `Saved changes to “${n}”.`, 'Your vault changes were saved.'),
        source: null,
      });
      return updated as Vault;
    } catch (error) {
      return saveFailed(error);
    }
  }, [invalidateVaults, saveFailed]);

  /** Makes the vault read-only for good. Only its owner can; returns null otherwise or on failure. */
  const archiveVault = useCallback(async (vault: Vault): Promise<Vault | null> => {
    if (!userId || vault.user_id !== userId) return null;
    try {
      const { data: archived, error } = await supabase
        .from('vaults')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', vault.id)
        .select()
        .single();
      if (error) throw error;
      void invalidateVaults();
      showToast({ title: 'Vault archived', description: `"${vault.name}" is now permanently read-only.`, source: null });
      return archived as Vault;
    } catch (error) {
      showToast({
        title: 'Could not archive vault',
        description: (error as Error)?.message || 'refhub could not archive this vault. Refresh and try again.',
        severity: 'error',
        source: null,
      });
      return null;
    }
  }, [userId, invalidateVaults]);

  /** Deletes the vault, unless it has forks. Only its owner can. */
  const deleteVault = useCallback(async (vault: Vault): Promise<DeleteVaultResult> => {
    if (!userId || vault.user_id !== userId) return 'failed';
    try {
      const { data: forks, error: forksError } = await supabase
        .from('vault_forks')
        .select('id')
        .eq('original_vault_id', vault.id);
      if (forksError) throw forksError;
      if (forks && forks.length > 0) {
        showToast({
          title: 'Vault cannot be deleted',
          description: `This vault has ${forks.length} fork${forks.length > 1 ? 's' : ''}. Public vaults with forks cannot be deleted; make it private or resolve the forks first.`,
          severity: 'error',
          source: null,
        });
        return 'has-forks';
      }

      const { error } = await supabase.rpc('delete_vault', { p_vault_id: vault.id });
      if (error) throw error;
      void invalidateVaults();
      showToast({
        title: 'Vault deleted',
        description: named(vault, (n) => `“${n}” was deleted.`, 'The vault was deleted.'),
        source: null,
      });
      return 'deleted';
    } catch (error) {
      showToast({
        title: 'Could not delete vault',
        description: (error as Error)?.message || 'refhub could not delete this vault. Refresh the page and try again.',
        severity: 'error',
        source: null,
      });
      return 'failed';
    }
  }, [userId, invalidateVaults]);

  return { createVault, updateVault, archiveVault, deleteVault };
}
