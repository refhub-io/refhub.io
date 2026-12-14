// The whole vault (every paper, tag link and relation), for what needs all of it: analytics, the
// health check, discovery, linking papers in the edit dialog, exporting a public vault. It's a
// React Query query (#265), per user and vault: loaded when first needed, marked stale when the
// vault changes, and loaded again while still needed, showing the last copy meanwhile. It used to
// be component state with its own promise and its own "last copy" bookkeeping.
//
// Not persisted (queryClient.ts leaves it out): it's a second, complete copy of a vault, and it
// loads only when something needs it.
import type { QueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ownerTag } from '@/lib/cacheOwner';
import { WHOLE_VAULT_KEY } from '@/lib/queryClient';
import { fetchWholeVault, type WholeVault } from '@/lib/vaultPaging';

export const wholeVaultKey = (owner: string | null | undefined, vaultId: string) => [WHOLE_VAULT_KEY, ownerTag(owner), vaultId] as const;

/** The query for one vault's whole content. Fresh until the vault changes (invalidateWholeVault). */
export const wholeVaultQueryOptions = (owner: string | null | undefined, vaultId: string) => ({
  queryKey: wholeVaultKey(owner, vaultId),
  queryFn: (): Promise<WholeVault | null> => fetchWholeVault(supabase, vaultId),
  staleTime: Infinity,
  // A failed load is reported and tried again when next needed, not retried in a loop.
  retry: false,
});

/** The whole vault: the cached copy while it's fresh, else loaded now. */
export function fetchWholeVaultQuery(queryClient: QueryClient, owner: string | null | undefined, vaultId: string): Promise<WholeVault | null> {
  return queryClient.fetchQuery(wholeVaultQueryOptions(owner, vaultId));
}

/** Marks the vault's whole content stale: loaded again now if something is showing it, else when next needed. */
export function invalidateWholeVault(queryClient: QueryClient, owner: string | null | undefined, vaultId: string): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: wholeVaultKey(owner, vaultId) });
}

/** Drops the vault's whole content (the user can't read the vault any more, or it's gone). */
export function removeWholeVault(queryClient: QueryClient, owner: string | null | undefined, vaultId: string): void {
  queryClient.removeQueries({ queryKey: wholeVaultKey(owner, vaultId) });
}
