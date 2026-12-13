import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Publication } from '@/types/database';
import type { PublicationFilter } from '@/types/filters';
import { handleError } from '@/lib/toast';
import { fetchLibraryPage, fetchLibraryTagCounts, type LibraryPage } from '@/lib/libraryPaging';
import { DEFAULT_VAULT_QUERY, sameVaultQuery, type PagedListSource, type VaultCursor, type VaultQuery } from '@/lib/vaultPaging';

type EntryMaps = Pick<LibraryPage, 'tagsMap' | 'vaultsMap' | 'copiesMap' | 'rowsMap' | 'relationCounts' | 'pdfAssetsMap'>;
const NO_MAPS: EntryMaps = { tagsMap: {}, vaultsMap: {}, copiesMap: {}, rowsMap: {}, relationCounts: {}, pdfAssetsMap: {} };

/** Only a page's maps: a whole page in state would carry its papers along. */
function pageMaps(page: LibraryPage): EntryMaps {
  return { tagsMap: page.tagsMap, vaultsMap: page.vaultsMap, copiesMap: page.copiesMap, rowsMap: page.rowsMap, relationCounts: page.relationCounts, pdfAssetsMap: page.pdfAssetsMap };
}

function mergeMaps(a: EntryMaps, b: EntryMaps): EntryMaps {
  return {
    tagsMap: { ...a.tagsMap, ...b.tagsMap },
    vaultsMap: { ...a.vaultsMap, ...b.vaultsMap },
    copiesMap: { ...a.copiesMap, ...b.copiesMap },
    rowsMap: { ...a.rowsMap, ...b.rowsMap },
    relationCounts: { ...a.relationCounts, ...b.relationCounts },
    pdfAssetsMap: { ...a.pdfAssetsMap, ...b.pdfAssetsMap },
  };
}

const NO_RULES: PublicationFilter[] = [];

/**
 * The signed-in user's "all papers" a page at a time (#295, step 4): the first page on load, more as
 * the list nears its end, and a fresh first page when the search, filters or sort change. Totals
 * and tag counts cover the whole library, or with `baseRules` (a smart collection's) only the
 * entries those match; the list's own filters apply on top. The updaters keep the loaded entries
 * in step with edits made on the page, without reloading.
 */
export function usePagedLibrary(
  userId: string | null,
  initialQuery: VaultQuery = DEFAULT_VAULT_QUERY,
  baseRules: PublicationFilter[] = NO_RULES,
) {
  // The rules by value: a caller's new array with the same rules isn't a change.
  const rulesKey = JSON.stringify(baseRules);
  const [query, setQueryState] = useState<VaultQuery>(initialQuery);
  const [papers, setPapers] = useState<Publication[]>([]);
  const [maps, setMaps] = useState<EntryMaps>(NO_MAPS);
  const [tagCounts, setTagCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [cursor, setCursor] = useState<VaultCursor | null>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Read by the callbacks when they run, so they keep one identity.
  const latest = useRef({ userId, query, cursor, papers, rules: baseRules });
  latest.current = { userId, query, cursor, papers, rules: latest.current?.rules ?? baseRules };
  /** What the server is asked: the list's query, with the base rules before its own filters. */
  const serverQuery = (q: VaultQuery): VaultQuery => ({ ...q, filters: [...latest.current.rules, ...q.filters] });
  const requestRef = useRef(0);

  const loadFirst = useCallback(async (q: VaultQuery) => {
    const request = ++requestRef.current;
    setLoading(true);
    try {
      const page = await fetchLibraryPage(supabase, serverQuery(q));
      if (request !== requestRef.current) return;
      setPapers(page.papers);
      setMaps(pageMaps(page));
      setTotal(page.total);
      setCursor(page.nextCursor);
      latest.current = { ...latest.current, papers: page.papers, cursor: page.nextCursor };
    } catch (err) {
      if (request === requestRef.current) handleError(err, 'loading your papers');
    } finally {
      // `loaded`: the first load has finished, loaded or not, so the page doesn't wait on it forever.
      if (request === requestRef.current) { setLoading(false); setLoaded(true); }
    }
  }, []);

  const refreshTagCounts = useCallback(() => {
    void fetchLibraryTagCounts(supabase, latest.current.rules).then(setTagCounts, () => {});
  }, []);

  /** The first page again, for the current query, and the tag counts: after changes made elsewhere. */
  const refresh = useCallback(async () => {
    if (!latest.current.userId) return;
    refreshTagCounts();
    await loadFirst(latest.current.query);
  }, [loadFirst, refreshTagCounts]);

  // A new user, or new base rules: start over.
  useEffect(() => {
    latest.current = { ...latest.current, rules: JSON.parse(rulesKey) as PublicationFilter[] };
    setPapers([]); setMaps(NO_MAPS); setTotal(0); setCursor(null); setLoaded(false); setTagCounts({});
    if (!userId) return;
    void loadFirst(latest.current.query);
    refreshTagCounts();
  }, [userId, rulesKey, loadFirst, refreshTagCounts]);

  const setQuery = useCallback((q: VaultQuery) => {
    if (sameVaultQuery(q, latest.current.query)) return;
    setQueryState(q);
    latest.current = { ...latest.current, query: q };
    if (latest.current.userId) void loadFirst(q);
  }, [loadFirst]);

  const moreRef = useRef<Promise<void> | null>(null);
  const loadPage = useCallback((limit?: number): Promise<void> => {
    if (moreRef.current) return moreRef.current;
    const { userId: id, query: q, cursor: after } = latest.current;
    if (!id || !after) return Promise.resolve();
    const request = requestRef.current;
    setLoadingMore(true);
    const run = fetchLibraryPage(supabase, serverQuery(q), after, limit).then((page) => {
      if (request !== requestRef.current) return;
      const known = new Set(latest.current.papers.map((p) => p.id));
      const fresh = page.papers.filter((p) => !known.has(p.id));
      latest.current = { ...latest.current, papers: [...latest.current.papers, ...fresh], cursor: page.nextCursor };
      setPapers((prev) => {
        const have = new Set(prev.map((p) => p.id));
        return [...prev, ...fresh.filter((p) => !have.has(p.id))];
      });
      setMaps((prev) => mergeMaps(prev, pageMaps(page)));
      setTotal(page.total);
      setCursor(page.nextCursor);
    }, (err) => { handleError(err, 'loading more papers'); }).finally(() => {
      moreRef.current = null;
      setLoadingMore(false);
    });
    moreRef.current = run;
    return run;
  }, []);
  const loadMore = useCallback(() => { void loadPage(); }, [loadPage]);
  const loadAll = useCallback(async () => {
    let guard = 0;
    while (latest.current.cursor && guard++ < 1000) await loadPage(500);
  }, [loadPage]);

  // Updaters for edits made on the page.
  const patchPaper = useCallback((id: string, patch: Partial<Publication>) => {
    setPapers((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } as Publication : p)));
  }, []);
  const setPaperTags = useCallback((id: string, tagIds: string[]) => {
    setMaps((prev) => ({ ...prev, tagsMap: { ...prev.tagsMap, [id]: tagIds } }));
    refreshTagCounts();
  }, [refreshTagCounts]);
  const setPaperPdf = useCallback((id: string, url: string | null) => {
    setMaps((prev) => ({ ...prev, pdfAssetsMap: { ...prev.pdfAssetsMap, [id]: url } }));
  }, []);
  const removeEntries = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    const gone = new Set(ids);
    const removed = latest.current.papers.filter((p) => gone.has(p.id)).length;
    setPapers((prev) => prev.filter((p) => !gone.has(p.id)));
    setTotal((prev) => Math.max(0, prev - removed));
    refreshTagCounts();
  }, [refreshTagCounts]);
  /** An entry's relation count, read again after its relations may have changed. */
  const refreshRelationCount = useCallback(async (id: string) => {
    // A stand-in is one of its own copies: each id once.
    const ids = [...new Set([id, ...(maps.copiesMap[id] ?? [])])];
    const { data, error } = await supabase.rpc('relations_for_papers', { p_publication_ids: ids });
    if (error) return;
    const count = new Set((data ?? []).map((r) => r.id)).size;
    setMaps((prev) => ({ ...prev, relationCounts: { ...prev.relationCounts, [id]: count } }));
  }, [maps.copiesMap]);

  const source = useMemo<PagedListSource>(() => ({
    total, hasMore: cursor != null, loadingMore, loadMore, loadAll, onQueryChange: setQuery, tagCounts,
  }), [total, cursor, loadingMore, loadMore, loadAll, setQuery, tagCounts]);

  return {
    ...maps, papers, tagCounts, total, loading, loaded, source, query,
    refresh, patchPaper, setPaperTags, setPaperPdf, removeEntries, refreshRelationCount,
  };
}
