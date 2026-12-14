import { QueryClient } from '@tanstack/react-query';
import { persistQueryClient, type PersistedClient } from '@tanstack/react-query-persist-client';
import { get, set, del } from 'idb-keyval';
import { warn } from '@/lib/logger';
import { getCacheOwner, ownerTag } from '@/lib/cacheOwner';

const PERSISTED_CACHE_KEY = 'refhub-query-cache';

/** The whole-vault queries' key (wholeVaultQuery.ts): defined here so persistence can leave them out without importing them. */
export const WHOLE_VAULT_KEY = 'whole-vault';

/**
 * Custom IndexedDB persister for React Query
 * Uses idb-keyval for simple key-value storage in IndexedDB
 */
const createIDBPersister = (canRestore: () => boolean, idbValidKey: IDBValidKey = PERSISTED_CACHE_KEY) => ({
  persistClient: async (client: PersistedClient) => {
    try {
      // Tagged with the user whose data it is at the moment it's written.
      await set(idbValidKey, { ...client, buster: ownerTag(getCacheOwner()) });
    } catch (error) {
      warn('QueryClient', 'Failed to persist cache:', error);
    }
  },
  restoreClient: async () => {
    try {
      const restored = await get<PersistedClient>(idbValidKey);
      // React Query hydrates in the same task this returns in, so no auth event can change the
      // owner between this check and the hydrate.
      return canRestore() ? restored : undefined;
    } catch (error) {
      warn('QueryClient', 'Failed to restore cache:', error);
      return undefined;
    }
  },
  removeClient: async () => {
    try {
      await del(idbValidKey);
    } catch (error) {
      warn('QueryClient', 'Failed to remove cache:', error);
    }
  },
});

/**
 * Query client with optimized defaults for reduced refetching
 * and better offline/idle experience
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Don't refetch when window regains focus - prevents idle refetch errors
      refetchOnWindowFocus: false,
      // Don't refetch when reconnecting - we use stale data and background refresh
      refetchOnReconnect: false,
      // Retry failed queries once before showing error
      retry: 1,
      // Data stays fresh for 5 minutes before being marked stale
      staleTime: 5 * 60 * 1000,
      // Keep unused data in cache for 30 minutes
      gcTime: 30 * 60 * 1000,
      // On error, keep previous data visible instead of showing error state
      placeholderData: (previousData: unknown) => previousData,
    },
    mutations: {
      // Retry mutations once on failure
      retry: 1,
    },
  },
});

/** Removes React Query's IndexedDB copy, so a later page load can't restore it. */
export async function removePersistedQueryCache(): Promise<void> {
  try {
    await del(PERSISTED_CACHE_KEY);
  } catch (error) {
    warn('QueryClient', 'Failed to remove persisted cache:', error);
  }
}

/**
 * Initialize query persistence to IndexedDB
 * Call this once at app startup
 */
/**
 * How the query cache is kept in IndexedDB, for the user who owns this tab's caches now. The
 * persisted copy is restored only if it was saved for that user, and only if they still do when
 * the read finishes: a sign-out or switch while it's being read discards it.
 */
export const queryPersistOptions = () => {
  const owner = getCacheOwner();
  return {
    persister: createIDBPersister(() => getCacheOwner() === owner),
    buster: ownerTag(owner),
    // Max age of persisted cache: 24 hours
    maxAge: 24 * 60 * 60 * 1000,
    // Dehydrate options - what to persist
    dehydrateOptions: {
      // Only persist successful queries with data, and not the whole-vault copies: a second,
      // complete copy of a vault, loaded only when something needs it (wholeVaultQuery.ts).
      shouldDehydrateQuery: (query: { queryKey: readonly unknown[]; state: { status: string; data: unknown } }) =>
        query.state.status === 'success' && query.state.data !== undefined && query.queryKey[0] !== WHOLE_VAULT_KEY,
    },
  };
};

/**
 * Restores and keeps the cache outside React (the tests use this). The app uses
 * PersistQueryClientProvider with queryPersistOptions(), which holds queries until the restore is
 * done: started after the first render, the restore lost the race and every reload fetched again.
 */
export const initQueryPersistence = () => persistQueryClient({ queryClient, ...queryPersistOptions() });

