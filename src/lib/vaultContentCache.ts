// The vault page's last shown content, per user and vault, kept in the React Query cache (#265): a
// return visit shows it at once while the page fetches the current content. It used to live in
// pageCache, a second cache with its own clearing on sign-out. In the query cache it's cleared
// with everything else, and the persisted copy restores only for the same user.
import type { QueryClient } from '@tanstack/react-query';
import { getCacheOwner, ownerTag } from '@/lib/cacheOwner';

export const vaultContentKey = (owner: string | null | undefined, vaultId: string) => ['vault-content', ownerTag(owner), vaultId] as const;

// Snapshots aren't watched by a query, so without this they'd be dropped 30 minutes after they
// were saved; the page cache kept them for the session.
const defaultsSet = new WeakSet<QueryClient>();
function ensureDefaults(queryClient: QueryClient) {
  if (defaultsSet.has(queryClient)) return;
  queryClient.setQueryDefaults(['vault-content'], { gcTime: Infinity });
  defaultsSet.add(queryClient);
}

export function getVaultContentSnapshot<T>(queryClient: QueryClient, vaultId: string, owner: string | null | undefined = getCacheOwner()): T | undefined {
  return queryClient.getQueryData<T>(vaultContentKey(owner, vaultId));
}

export function setVaultContentSnapshot<T>(queryClient: QueryClient, vaultId: string, snapshot: T, owner: string | null | undefined = getCacheOwner()): void {
  ensureDefaults(queryClient);
  queryClient.setQueryData<T>(vaultContentKey(owner, vaultId), snapshot);
}

export function hasVaultContentSnapshot(queryClient: QueryClient, vaultId: string, owner: string | null | undefined = getCacheOwner()): boolean {
  return getVaultContentSnapshot(queryClient, vaultId, owner) !== undefined;
}

/** Drops the vault's snapshot, for every user (after the vault is deleted, or can't be read). */
export function clearVaultContentSnapshot(queryClient: QueryClient, vaultId: string): void {
  queryClient.removeQueries({ queryKey: ['vault-content'], predicate: (query) => query.queryKey[2] === vaultId });
}
