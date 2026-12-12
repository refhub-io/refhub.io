import { useCallback, useEffect, useMemo } from 'react';
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import {
  fetchCodexTopicSuggestions,
  fetchCodexVaultsPage,
  type CodexVault,
  type CodexVaultsCursor,
} from '@/lib/codexVaults';

const CODEX_VAULTS = 'codex-vaults';

/**
 * The Codex's public vaults, a page at a time (#265): the database searches, filters, counts and
 * pages them (#275). Cached by search and category, so a return visit shows the cards at once and
 * refreshes them in the background. A change to any vault reloads the pages shown, once things
 * settle.
 */
export function useCodexVaults(search: string, category: string | null) {
  const queryClient = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: [CODEX_VAULTS, search, category],
    queryFn: ({ pageParam }) => fetchCodexVaultsPage(supabase, { search, category, after: pageParam }),
    initialPageParam: null as CodexVaultsCursor | null,
    getNextPageParam: (last) => last.next,
    // Public data, kept current by realtime while the page is open; refreshed on every visit.
    staleTime: 0,
    // A new search keeps the cards shown until its own arrive.
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    if (query.error) logger.error('TheCodex', 'Error fetching public vaults:', query.error);
  }, [query.error]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel('public-vaults-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vaults' }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => { void queryClient.invalidateQueries({ queryKey: [CODEX_VAULTS] }); }, 1000);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const pages = query.data?.pages;
  const vaults = useMemo(() => {
    const seen = new Set<string>();
    const all: CodexVault[] = [];
    for (const page of pages ?? []) for (const vault of page.vaults) {
      if (!seen.has(vault.id)) { seen.add(vault.id); all.push(vault); }
    }
    return all;
  }, [pages]);

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  return {
    vaults,
    /** Every vault matching the search and category. */
    total: pages?.at(-1)?.total ?? 0,
    /** Every public vault's category (sent with a first page). */
    categories: pages?.[0]?.categories ?? [],
    loading: query.isPending,
    loadingMore: isFetchingNextPage,
    loadMore,
  };
}

/** The most common topics on public papers containing `search`, for the Codex search. */
export function useCodexTopicSuggestions(search: string) {
  const query = useQuery({
    queryKey: ['codex-topics', search],
    queryFn: async () => (await fetchCodexTopicSuggestions(supabase, search)).map((s) => s.topic),
    staleTime: 0,
    // A new search keeps the cards shown until its own arrive.
    placeholderData: keepPreviousData,
  });
  useEffect(() => {
    if (query.error) logger.error('TheCodex', 'Error fetching topic suggestions:', query.error);
  }, [query.error]);
  return { topics: query.data ?? [], loading: query.isFetching };
}
