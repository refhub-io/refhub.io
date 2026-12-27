// The vaults a user can limit an API key to: their own and those shared with them, with their role.
// One list for the API keys page and the OAuth consent page.
import { supabase } from '@/integrations/supabase/client';

export interface AccessibleVault {
  id: string;
  name: string;
  updatedAt: string;
  permission: 'owner' | 'editor' | 'viewer';
}

export async function loadAccessibleVaults(userId: string, userEmail?: string | null): Promise<AccessibleVault[]> {
  const shareFilters = [`shared_with_user_id.eq.${userId}`];
  if (userEmail) {
    shareFilters.unshift(`shared_with_email.eq.${userEmail}`);
  }

  const [{ data: ownedVaults, error: ownedError }, { data: shares, error: shareError }] = await Promise.all([
    supabase.from('vaults').select('id, name, updated_at').eq('user_id', userId).order('name'),
    supabase
      .from('vault_shares')
      .select('vault_id, role')
      .or(shareFilters.join(',')),
  ]);

  if (ownedError) throw ownedError;
  if (shareError) throw shareError;

  const vaultMap = new Map<string, AccessibleVault>();

  for (const vault of ownedVaults ?? []) {
    vaultMap.set(vault.id, {
      id: vault.id,
      name: vault.name,
      updatedAt: vault.updated_at,
      permission: 'owner',
    });
  }

  const sharedVaultIds = Array.from(
    new Set((shares ?? []).map((share) => share.vault_id).filter((vaultId): vaultId is string => Boolean(vaultId))),
  );

  if (sharedVaultIds.length > 0) {
    const { data: sharedVaults, error: sharedVaultsError } = await supabase
      .from('vaults')
      .select('id, name, updated_at')
      .in('id', sharedVaultIds);

    if (sharedVaultsError) throw sharedVaultsError;

    for (const vault of sharedVaults ?? []) {
      const role = shares?.find((share) => share.vault_id === vault.id)?.role;
      const permission: AccessibleVault['permission'] =
        role === 'owner' || role === 'editor' || role === 'viewer' ? role : 'viewer';

      if (!vaultMap.has(vault.id)) {
        vaultMap.set(vault.id, {
          id: vault.id,
          name: vault.name,
          updatedAt: vault.updated_at,
          permission,
        });
      }
    }
  }
  return Array.from(vaultMap.values()).sort((a, b) => a.name.localeCompare(b.name));
}
