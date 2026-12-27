import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { getVaultForkInfo, type VaultForkInfo } from '@/lib/vaultFork';
import type { Vault } from '@/types/database';

export interface VaultOwnerName {
  display_name: string | null;
  username: string | null;
}

export interface VaultHeaderInfo {
  favoritesCount: number;
  forkCount: number;
  /** The vault owner's name. */
  owner: VaultOwnerName | null;
  /** Where the vault was forked from, if it's a fork. */
  forkInfo: VaultForkInfo | null;
}

const EMPTY: VaultHeaderInfo = { favoritesCount: 0, forkCount: 0, owner: null, forkInfo: null };

export const vaultHeaderKey = (vaultId: string | undefined) => ['vault-header', vaultId] as const;

/** Everything in the header, at once. A part that fails shows as empty: it's decoration. */
async function fetchVaultHeaderInfo(vault: Pick<Vault, 'id' | 'user_id'>): Promise<VaultHeaderInfo> {
  const [favorites, forks, owner, forkInfo] = await Promise.all([
    supabase.from('vault_favorites').select('*', { count: 'exact', head: true }).eq('vault_id', vault.id),
    supabase.from('vault_forks').select('*', { count: 'exact', head: true }).eq('original_vault_id', vault.id),
    // The metadata a protected vault shows before access has no owner id.
    vault.user_id
      ? supabase.from('profiles').select('display_name, username').eq('user_id', vault.user_id).maybeSingle()
      : Promise.resolve({ data: null }),
    getVaultForkInfo(vault.id).catch(() => null),
  ]);
  return {
    favoritesCount: favorites.count || 0,
    forkCount: forks.count || 0,
    owner: owner.data ?? null,
    forkInfo,
  };
}

/**
 * A vault's header (#266, shared by the vault page and the public page): how many favorited and
 * forked it, its owner's name, and what it was forked from. Cached per vault; another vault starts
 * from nothing rather than showing the last one's.
 */
export function useVaultHeaderInfo(vault: Pick<Vault, 'id' | 'user_id'> | null) {
  const queryClient = useQueryClient();
  const vaultId = vault?.id;
  const query = useQuery({
    queryKey: vaultHeaderKey(vaultId),
    queryFn: () => fetchVaultHeaderInfo(vault!),
    enabled: !!vault,
    staleTime: 0,
    placeholderData: () => undefined,
  });

  /** After the user favorites (+1) or unfavorites (-1) the vault, without asking again. */
  const adjustFavorites = useCallback((delta: number) => {
    queryClient.setQueryData<VaultHeaderInfo>(vaultHeaderKey(vaultId), (prev) =>
      prev && { ...prev, favoritesCount: Math.max(0, prev.favoritesCount + delta) });
  }, [queryClient, vaultId]);

  // loaded: the counts, owner and fork info are known (or failed), so a header can draw them once.
  return { ...(query.data ?? EMPTY), adjustFavorites, loaded: query.data !== undefined || query.isError };
}
