// The vault page's content, per user and vault, in the React Query cache (#265): the vault, its
// loaded papers, tags, tag links, paging, shares and stored PDFs. VaultContentContext reads it and
// writes every change to it (loads, realtime events, edits), so it's the page's state, not a copy:
// a return visit, or a reload through the persisted cache, shows it at once while it refreshes. It
// used to be a snapshot in pageCache, a second cache with its own clearing on sign-out.
import type { QueryClient } from '@tanstack/react-query';
import { getCacheOwner, ownerTag } from '@/lib/cacheOwner';

export const vaultContentKey = (owner: string | null | undefined, vaultId: string) => ['vault-content', ownerTag(owner), vaultId] as const;

// Kept for the session, as the page cache kept its copy: a vault the page isn't showing has no
// one watching its content, and would otherwise be dropped after 30 minutes.
const defaultsSet = new WeakSet<QueryClient>();
function ensureDefaults(queryClient: QueryClient) {
  if (defaultsSet.has(queryClient)) return;
  queryClient.setQueryDefaults(['vault-content'], { gcTime: Infinity });
  defaultsSet.add(queryClient);
}

export function getVaultContentSnapshot<T>(queryClient: QueryClient, vaultId: string, owner: string | null | undefined = getCacheOwner()): T | undefined {
  return queryClient.getQueryData<T>(vaultContentKey(owner, vaultId));
}

/** Sets the vault's content, or updates it from the current one (undefined when there's none). */
export function setVaultContentSnapshot<T>(
  queryClient: QueryClient,
  vaultId: string,
  snapshot: T | ((prev: T | undefined) => T),
  owner: string | null | undefined = getCacheOwner(),
): void {
  ensureDefaults(queryClient);
  queryClient.setQueryData<T>(vaultContentKey(owner, vaultId), snapshot as T | ((prev: T | undefined) => T));
}

export function hasVaultContentSnapshot(queryClient: QueryClient, vaultId: string, owner: string | null | undefined = getCacheOwner()): boolean {
  return getVaultContentSnapshot(queryClient, vaultId, owner) !== undefined;
}

/** Drops the vault's snapshot, for every user (after the vault is deleted, or can't be read). */
export function clearVaultContentSnapshot(queryClient: QueryClient, vaultId: string): void {
  queryClient.removeQueries({ queryKey: ['vault-content'], predicate: (query) => query.queryKey[2] === vaultId });
}
