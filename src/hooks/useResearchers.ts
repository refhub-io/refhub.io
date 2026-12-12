import { useCallback, useEffect, useMemo } from 'react';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import { fetchResearchersPage, type ResearcherCardData, type ResearcherSort } from '@/lib/researchers';

/**
 * The researchers directory, a page at a time (#265): the database searches, sorts and pages it
 * (#275). Cached by search and sort, so a return visit shows the cards at once and refreshes them
 * in the background. Signed-in only (`enabled`).
 */
export function useResearchers(search: string, sort: ResearcherSort, enabled: boolean) {
  const query = useInfiniteQuery({
    queryKey: ['researchers', search, sort],
    queryFn: ({ pageParam }) => fetchResearchersPage(supabase, { search, sort, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, page) => n + page.researchers.length, 0);
      return loaded < last.total && last.researchers.length > 0 ? loaded : undefined;
    },
    enabled,
    staleTime: 0,
    // A new search keeps the cards shown until its own arrive.
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    if (query.error) logger.error('Users', 'Error fetching users:', query.error);
  }, [query.error]);

  const pages = query.data?.pages;
  const researchers = useMemo(() => {
    const seen = new Set<string>();
    const all: ResearcherCardData[] = [];
    for (const page of pages ?? []) for (const r of page.researchers) {
      if (!seen.has(r.user_id)) { seen.add(r.user_id); all.push(r); }
    }
    return all;
  }, [pages]);

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  return {
    researchers,
    /** Every researcher matching the search, not just the pages loaded so far. */
    total: pages?.at(-1)?.total ?? 0,
    loading: enabled && query.isPending,
    loadingMore: isFetchingNextPage,
    loadMore,
  };
}
