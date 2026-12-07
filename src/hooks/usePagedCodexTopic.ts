import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Publication } from '@/types/database';
import type { TopicMatchSignal } from '@/lib/codexDiscovery';
import { handleError } from '@/lib/toast';
import { fetchCodexTopicPage } from '@/lib/codexTopicPaging';
import { DEFAULT_VAULT_QUERY, sameVaultQuery, type PagedListSource, type VaultCursor, type VaultQuery } from '@/lib/vaultPaging';

/**
 * A Codex topic's direct matches (`direct`), or the papers related to them, a page at a time
 * (#295): the first page, more as the list nears its end, and a fresh first page when the list's
 * search, filters or sort change. `topic` null loads nothing.
 */
export function usePagedCodexTopic(topic: string | null, direct: boolean, initialQuery: VaultQuery = DEFAULT_VAULT_QUERY) {
  const [query, setQueryState] = useState<VaultQuery>(initialQuery);
  const [papers, setPapers] = useState<Publication[]>([]);
  const [signals, setSignals] = useState<Record<string, TopicMatchSignal[]>>({});
  const [vaultIds, setVaultIds] = useState<Record<string, string>>({});
  const [citations, setCitations] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [cursor, setCursor] = useState<VaultCursor | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const latest = useRef({ topic, query, cursor, papers });
  latest.current = { topic, query, cursor, papers };
  const requestRef = useRef(0);

  const loadFirst = useCallback(async (t: string, q: VaultQuery) => {
    const request = ++requestRef.current;
    try {
      const page = await fetchCodexTopicPage(supabase, t, direct, q);
      if (request !== requestRef.current) return;
      setPapers(page.papers); setSignals(page.signals); setVaultIds(page.vaultIds); setCitations(page.citations);
      setTotal(page.total); setCursor(page.nextCursor);
      latest.current = { ...latest.current, papers: page.papers, cursor: page.nextCursor };
    } catch (err) {
      if (request === requestRef.current) handleError(err, 'loading this topic\'s papers');
    } finally {
      if (request === requestRef.current) setLoaded(true);
    }
  }, [direct]);

  useEffect(() => {
    setPapers([]); setSignals({}); setVaultIds({}); setCitations({}); setTotal(0); setCursor(null); setLoaded(false);
    if (!topic) return;
    void loadFirst(topic, latest.current.query);
  }, [topic, loadFirst]);

  const setQuery = useCallback((q: VaultQuery) => {
    if (sameVaultQuery(q, latest.current.query)) return;
    setQueryState(q);
    latest.current = { ...latest.current, query: q };
    if (latest.current.topic) void loadFirst(latest.current.topic, q);
  }, [loadFirst]);

  const moreRef = useRef<Promise<void> | null>(null);
  const loadPage = useCallback((limit?: number): Promise<void> => {
    if (moreRef.current) return moreRef.current;
    const { topic: t, query: q, cursor: after } = latest.current;
    if (!t || !after) return Promise.resolve();
    const request = requestRef.current;
    setLoadingMore(true);
    const run = fetchCodexTopicPage(supabase, t, direct, q, after, limit).then((page) => {
      if (request !== requestRef.current) return;
      const known = new Set(latest.current.papers.map((p) => p.id));
      const fresh = page.papers.filter((p) => !known.has(p.id));
      latest.current = { ...latest.current, papers: [...latest.current.papers, ...fresh], cursor: page.nextCursor };
      setPapers((prev) => [...prev, ...fresh]);
      setSignals((prev) => ({ ...prev, ...page.signals }));
      setVaultIds((prev) => ({ ...prev, ...page.vaultIds }));
      setCitations((prev) => ({ ...prev, ...page.citations }));
      setTotal(page.total); setCursor(page.nextCursor);
    }, (err) => { handleError(err, 'loading more papers'); }).finally(() => {
      moreRef.current = null;
      setLoadingMore(false);
    });
    moreRef.current = run;
    return run;
  }, [direct]);
  const loadMore = useCallback(() => { void loadPage(); }, [loadPage]);
  const loadAll = useCallback(async () => {
    let guard = 0;
    while (latest.current.cursor && guard++ < 1000) await loadPage(500);
  }, [loadPage]);

  const source = useMemo<PagedListSource>(() => ({
    total, hasMore: cursor != null, loadingMore, loadMore, loadAll, onQueryChange: setQuery,
  }), [total, cursor, loadingMore, loadMore, loadAll, setQuery]);

  return { papers, signals, vaultIds, citations, total, loaded, source };
}
