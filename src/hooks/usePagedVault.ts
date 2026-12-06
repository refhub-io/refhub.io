import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Publication, PublicationTag } from '@/types/database';
import { handleError } from '@/lib/toast';
import {
  DEFAULT_VAULT_QUERY, fetchVaultPage, fetchVaultTagCounts, fetchWholeVault, sameVaultQuery,
  type PagedListSource, type VaultCursor, type VaultQuery, type WholeVault,
} from '@/lib/vaultPaging';

/**
 * A vault's papers a page at a time (#295), for pages without the vault content context (the
 * public vault page): the same server functions and rules as the vault page. `whole` loads with
 * ensureWholeVault() for what needs every paper (analytics, citing the collection).
 */
export function usePagedVault(vaultId: string | null, initialQuery: VaultQuery = DEFAULT_VAULT_QUERY) {
  const [query, setQueryState] = useState<VaultQuery>(initialQuery);
  const [papers, setPapers] = useState<Publication[]>([]);
  const [tagLinks, setTagLinks] = useState<PublicationTag[]>([]);
  const [relationCounts, setRelationCounts] = useState<Record<string, number>>({});
  const [pdfAssetsMap, setPdfAssetsMap] = useState<Record<string, string | null>>({});
  const [tagCounts, setTagCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [cursor, setCursor] = useState<VaultCursor | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [whole, setWhole] = useState<WholeVault | null>(null);

  // Read by the callbacks when they run, so they keep one identity.
  const latest = useRef({ vaultId, query, cursor, papers });
  latest.current = { vaultId, query, cursor, papers };
  const requestRef = useRef(0);

  const loadFirst = useCallback(async (id: string, q: VaultQuery) => {
    const request = ++requestRef.current;
    setLoading(true);
    try {
      const page = await fetchVaultPage(supabase, id, q);
      if (request !== requestRef.current) return;
      setPapers(page.papers);
      setTagLinks(page.tagLinks);
      setRelationCounts(page.relationCounts);
      setPdfAssetsMap(page.pdfAssetsMap);
      setTotal(page.total);
      setCursor(page.nextCursor);
      latest.current = { ...latest.current, papers: page.papers, cursor: page.nextCursor };
    } catch (err) {
      if (request === requestRef.current) handleError(err, 'loading papers', true);
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, []);

  // A new vault: its first page and its tag counts.
  useEffect(() => {
    setPapers([]); setTagLinks([]); setRelationCounts({}); setPdfAssetsMap({}); setTotal(0); setCursor(null); setWhole(null);
    wholeRef.current = null;
    if (!vaultId) return;
    void loadFirst(vaultId, latest.current.query);
    void fetchVaultTagCounts(supabase, vaultId).then(setTagCounts, () => {});
  }, [vaultId, loadFirst]);

  const setQuery = useCallback((q: VaultQuery) => {
    if (sameVaultQuery(q, latest.current.query)) return;
    setQueryState(q);
    latest.current = { ...latest.current, query: q };
    if (latest.current.vaultId) void loadFirst(latest.current.vaultId, q);
  }, [loadFirst]);

  const moreRef = useRef<Promise<void> | null>(null);
  const loadPage = useCallback((limit?: number): Promise<void> => {
    if (moreRef.current) return moreRef.current;
    const { vaultId: id, query: q, cursor: after } = latest.current;
    if (!id || !after) return Promise.resolve();
    const request = requestRef.current;
    setLoadingMore(true);
    const run = fetchVaultPage(supabase, id, q, after, limit).then((page) => {
      if (request !== requestRef.current) return;
      const known = new Set(latest.current.papers.map((p) => p.id));
      const fresh = page.papers.filter((p) => !known.has(p.id));
      latest.current = { ...latest.current, papers: [...latest.current.papers, ...fresh], cursor: page.nextCursor };
      setPapers((prev) => [...prev, ...fresh.filter((p) => !prev.some((q2) => q2.id === p.id))]);
      setTagLinks((prev) => [...prev, ...page.tagLinks.filter((l) => !prev.some((q2) => q2.id === l.id))]);
      setRelationCounts((prev) => ({ ...prev, ...page.relationCounts }));
      setPdfAssetsMap((prev) => ({ ...prev, ...page.pdfAssetsMap }));
      setTotal(page.total);
      setCursor(page.nextCursor);
    }, (err) => { handleError(err, 'loading more papers', true); }).finally(() => {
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

  const wholeRef = useRef<Promise<WholeVault | null> | null>(null);
  const ensureWholeVault = useCallback((): Promise<WholeVault | null> => {
    const id = latest.current.vaultId;
    if (!id) return Promise.resolve(null);
    if (wholeRef.current) return wholeRef.current;
    const promise = fetchWholeVault(supabase, id).then((loaded) => {
      if (latest.current.vaultId === id) setWhole(loaded);
      return loaded;
    }, (err) => {
      wholeRef.current = null;
      handleError(err, 'loading the vault', true);
      return null;
    });
    wholeRef.current = promise;
    return promise;
  }, []);

  const source = useMemo<PagedListSource>(() => ({
    total, hasMore: cursor != null, loadingMore, loadMore, loadAll, onQueryChange: setQuery, tagCounts,
  }), [total, cursor, loadingMore, loadMore, loadAll, setQuery, tagCounts]);

  return { papers, tagLinks, relationCounts, pdfAssetsMap, tagCounts, total, loading, source, whole, ensureWholeVault, query };
}
