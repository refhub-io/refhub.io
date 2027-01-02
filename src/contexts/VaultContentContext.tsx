import { createContext, useContext, useState, ReactNode, useEffect, useCallback, useMemo, useRef, type Context } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Publication, Vault, Tag, PublicationTag, VaultShare } from '@/types/database';
import { handleError } from '@/lib/toast';
import { debug, warn, error as logError } from '@/lib/logger';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { clearVaultContentSnapshot, hasVaultContentSnapshot, setVaultContentSnapshot, vaultContentKey } from '@/lib/vaultContentCache';
import { fetchWholeVaultQuery, invalidateWholeVault as invalidateWholeVaultQuery, removeWholeVault, wholeVaultKey, wholeVaultQueryOptions } from '@/lib/wholeVaultQuery';
import { createEchoGuard, mergeIntoPublications, mergeIntoTags, mergeIntoWholeVault, type MergeOutcome } from '@/lib/applyMergeLocally';
import { syncDrivePdfAsset } from '@/lib/pdfAssets';
import { formatVaultPublication, type VaultPublicationInput } from '@/lib/formatVaultPublication';
import {
  DEFAULT_VAULT_QUERY, fetchVaultMeta, fetchVaultPage, fetchVaultTagCounts, persistedVaultQuery, sameVaultQuery,
  type VaultCursor, type VaultQuery, type WholeVault,
} from '@/lib/vaultPaging';
import { createVaultContentEdits, type VaultContentEdits } from '@/lib/vaultContentEdits';

// Info about the last activity in the vault
/** A vault_publications row as realtime sends it: an UPDATE may leave out unchanged large columns. */
type VaultPublicationRecord = VaultPublicationInput & { updated_by?: string | null; created_at?: string; updated_at?: string };
/** A publication_relations row as this vault's topic sends it. */
type RelationRecord = { id?: string; publication_id?: string; related_publication_id?: string };

export type ActivityType = 'publication_added' | 'publication_updated' | 'publication_removed' | 'tag_added' | 'tag_updated' | 'tag_removed';

export interface LastActivityInfo {
  timestamp: string;
  userId: string | null;
  userName: string | null;
  type: ActivityType;
}

// The vault's content, as the React Query cache holds it, per user and vault (#265).
interface VaultContentCache {
  currentVault: Vault | null;
  /** The loaded pages of the current query, not the whole vault (#295). */
  publications: Publication[];
  tags: Tag[];
  publicationTags: PublicationTag[];
  paging: VaultPaging;
  vaultShares: VaultShare[];
  pdfAssetsMap: Record<string, string | null>;
}

/** What the vault page shows. */
/**
 * The vault's papers load a page at a time (#295): the query the list shows, where the next page
 * starts, and the counts the page shows for the whole vault, not only the loaded papers.
 */
export interface VaultPaging {
  query: VaultQuery;
  /** Papers matching the query. */
  total: number;
  /** Every paper in the vault. */
  vaultPaperCount: number;
  nextCursor: VaultCursor | null;
  /** Paper id to relation count, for the loaded papers. */
  relationCounts: Record<string, number>;
  /** Tag id to paper count, over the whole vault. */
  tagCounts: Record<string, number>;
}

const EMPTY_PAGING: VaultPaging = { query: DEFAULT_VAULT_QUERY, total: 0, vaultPaperCount: 0, nextCursor: null, relationCounts: {}, tagCounts: {} };

export interface VaultContentState {
  currentVault: Vault | null;
  /** The loaded papers of the current query (paging.query), in its order. */
  publications: Publication[];
  tags: Tag[];
  /** The loaded papers' tag links. */
  publicationTags: PublicationTag[];
  paging: VaultPaging;
  /** Loading the next page. */
  loadingMore: boolean;
  /**
   * The whole vault (#265): loaded by ensureWholeVault(), or while setWholeVaultWanted(true). After
   * a change it's the last copy until the new one loads, which happens at once while it's wanted.
   */
  wholeVault: WholeVault | null;
  loading: boolean;
  error: string | null;
  lastActivity: LastActivityInfo | null;
  pdfAssetsMap: Record<string, string | null>;
}

/** The vault's shares and the realtime connection: kept apart, since the vault page shows neither. */
export interface VaultContentStatus {
  vaultShares: VaultShare[];
  isRealtimeConnected: boolean;
}

/**
 * Everything that changes the vault's content, as named actions: no raw setters. The object only
 * changes when the user or the vault does, so a component that only acts never re-renders for
 * the content changing.
 */
export interface VaultContentActions extends VaultContentEdits {
  /** A merge of two copies (the duplicates dialog), applied in place: no reload of the vault. */
  applyMerge: (merged: MergeOutcome) => void;
  setCurrentVaultId: (vaultId: string) => void;
  refreshVaultContent: () => Promise<void>;
  updateCurrentVault: (vault: Vault) => void;
  updateLastActivity: (type: ActivityType, userId: string | null) => void;
  updatePdfAsset: (vaultPublicationId: string, url: string | null) => Promise<void>;
  /** Shows the first page for a new search, filters or sort. */
  setQuery: (query: VaultQuery) => void;
  /** Loads the next page of the current query. */
  loadMore: () => Promise<void>;
  /** Loads every remaining page of the current query. */
  loadAll: () => Promise<void>;
  /** The whole vault, for what needs every paper (analytics, health check, discovery): the cached copy while fresh, else loaded. */
  ensureWholeVault: () => Promise<WholeVault | null>;
  /** Whether a page is showing something that needs the whole vault: while it is, a change loads it again. */
  setWholeVaultWanted: (wanted: boolean) => void;
}

// Separate contexts, so a component re-renders only for what it reads.
const VaultContentStateContext = createContext<VaultContentState | undefined>(undefined);
const VaultContentStatusContext = createContext<VaultContentStatus | undefined>(undefined);
const VaultContentActionsContext = createContext<VaultContentActions | undefined>(undefined);

interface VaultContentProviderProps {
  children: ReactNode;
  /** The vault the page opens on, so its cached content shows on the first render. */
  vaultId?: string;
}

export function VaultContentProvider({ children, vaultId: initialVaultId }: VaultContentProviderProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  // The user's id, read when a fetch runs. Fetches start on visits (visitNonce), not on every new
  // user object: the auth state hands over a new one with the same id on each token refresh, and
  // several while a session restores, and each one used to start another fetch. A change of user
  // still counts as a visit, since setCurrentVaultId depends on the id and VaultDetail calls it
  // again; that call is also what clears the previous user's content.
  const userIdRef = useRef(user?.id);
  userIdRef.current = user?.id;
  const userId = user?.id;
  const [loadingMore, setLoadingMore] = useState(false);
  const [wholeVaultWanted, setWholeVaultWanted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(false);
  const [lastActivity, setLastActivity] = useState<LastActivityInfo | null>(null);

  const [currentVaultId, setCurrentVaultIdState] = useState<string | null>(initialVaultId ?? null);
  // Bumped on every setCurrentVaultId call, including revisits to the same
  // vault. currentVaultId alone doesn't change value on a revisit (React
  // bails out of the state update when the new value === the old one), so
  // without this the fetch-triggering effect below would never re-run and
  // the vault would keep showing whatever was last fetched this session --
  // stale relative to edits made elsewhere (e.g. from the All Papers view)
  // while the vault page wasn't mounted.
  const [visitNonce, setVisitNonce] = useState(0);

  // Always holds the vault id most recently requested via setCurrentVaultId,
  // updated synchronously (unlike currentVaultId state, which only takes
  // effect on the next render). fetchVaultContent compares against this
  // right before committing its result, so a slower, older fetch (e.g. from
  // rapidly switching vault A -> B) can't win a race and overwrite newer
  // state with vault A's data after vault B is already selected.
  const latestRequestedVaultIdRef = useRef<string | null>(initialVaultId ?? null);

  // The content lives in the React Query cache (#265), per user and vault: loads, realtime
  // events and edits all write there, so there's no second copy to keep in step, and a return
  // visit (or a reload, through the persisted cache) shows the vault at once while it refreshes.
  // Never another vault's content while this one loads: no placeholder.
  const { data: cachedContent } = useQuery<VaultContentCache>({
    queryKey: vaultContentKey(userId, currentVaultId ?? ''),
    queryFn: skipToken,
    placeholderData: () => undefined,
    // Kept for the session: a vault left a while ago still shows at once when revisited.
    gcTime: Infinity,
  });
  // A vault with nothing cached yet shows nothing, with the list's last query (search, filters, sort).
  const lastQueryRef = useRef<VaultQuery>(persistedVaultQuery());
  const emptyContent = useCallback((): VaultContentCache => ({
    currentVault: null, publications: [], tags: [], publicationTags: [],
    paging: { ...EMPTY_PAGING, query: lastQueryRef.current }, vaultShares: [], pdfAssetsMap: {},
  }), []);
  // One empty object per vault and user, so an empty vault doesn't re-render its readers each time.
  const emptyRef = useRef<{ key: string; value: VaultContentCache } | null>(null);
  const emptyKey = `${userId ?? ''}:${currentVaultId ?? ''}`;
  if (emptyRef.current?.key !== emptyKey) emptyRef.current = { key: emptyKey, value: emptyContent() };
  const empty = emptyRef.current.value;
  const content = cachedContent ?? empty;
  const { currentVault, publications, tags, publicationTags, paging, vaultShares, pdfAssetsMap } = content;
  lastQueryRef.current = paging.query;

  /** Changes one field of a vault's cached content. */
  const writeContent = useCallback(<K extends keyof VaultContentCache>(
    vaultId: string | null,
    field: K,
    update: VaultContentCache[K] | ((prev: VaultContentCache[K]) => VaultContentCache[K]),
  ) => {
    if (!vaultId) return;
    setVaultContentSnapshot<VaultContentCache>(queryClient, vaultId, (prev) => {
      const base = prev ?? emptyContent();
      const next = typeof update === 'function'
        ? (update as (value: VaultContentCache[K]) => VaultContentCache[K])(base[field])
        : update;
      return prev && next === base[field] ? prev : { ...base, [field]: next };
    }, userIdRef.current);
  }, [queryClient, emptyContent]);
  // The current vault's fields, like React's setters.
  type Setter<K extends keyof VaultContentCache> = (update: VaultContentCache[K] | ((prev: VaultContentCache[K]) => VaultContentCache[K])) => void;
  const setter = useCallback(<K extends keyof VaultContentCache>(field: K): Setter<K> =>
    (update) => writeContent(latestRequestedVaultIdRef.current, field, update), [writeContent]);
  const [setCurrentVault, setPublications, setTags, setPublicationTags, setPaging, setPdfAssetsMap] = useMemo(() => [
    setter('currentVault'), setter('publications'), setter('tags'), setter('publicationTags'),
    setter('paging'), setter('pdfAssetsMap'),
  ] as const, [setter]);

  // The latest state, read by actions when they run, so they keep one identity across updates.
  const latest = useRef({ currentVaultId, currentVault, publications, tags, publicationTags, paging, vaultShares, pdfAssetsMap });
  latest.current = { currentVaultId, currentVault, publications, tags, publicationTags, paging, vaultShares, pdfAssetsMap };

  // Stable ref to the latest publications array so the realtime subscription
  // callback can check relevance without causing the subscription to be torn
  // down and re-created whenever publications change.
  const publicationsRef = useRef<Publication[]>(publications);
  publicationsRef.current = publications;
  
  // Track when we made a local activity update to prevent realtime from overwriting it
  const lastLocalActivityUpdateRef = useRef<number>(0);
  
  // Cache for user profile names to avoid repeated lookups
  const userProfileCacheRef = useRef<Map<string, string>>(new Map());
  
  // Track if we have cached data for the current vault (to skip loading state)
  const hasCachedContentRef = useRef(false);

  // The vault's own row changed here (settings saved, archived): the cached content follows.
  const updateCurrentVault = useCallback((vault: Vault) => {
    setCurrentVault(vault);
  }, [setCurrentVault]);
  
  // Helper to get user display name (with caching)
  const getUserDisplayName = useCallback(async (userId: string): Promise<string | null> => {
    if (userProfileCacheRef.current.has(userId)) {
      return userProfileCacheRef.current.get(userId) || null;
    }
    
    try {
      // By the account's id: profiles.user_id. (A profile's own id is a random key, never the account's.)
      const { data: profile, error } = await supabase
        .from('profiles')
        .select('display_name, username')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) {
        warn('VaultContentContext', 'Error fetching profile for user:', userId, error);
        return null;
      }
      
      const displayName = profile?.display_name || profile?.username || null;
      debug('VaultContentContext', 'getUserDisplayName result:', { userId, displayName, profile });
      if (displayName) {
        userProfileCacheRef.current.set(userId, displayName);
      }
      return displayName;
    } catch (err) {
      warn('VaultContentContext', 'Failed to fetch user display name:', err);
      return null;
    }
  }, []);
  
  // Helper to update last activity
  // isFromRealtime: if true, this is from a realtime event (may have stale user info)
  const updateLastActivity = useCallback(async (
    type: ActivityType,
    userId: string | null,
    timestamp?: string,
    isFromRealtime?: boolean
  ) => {
    debug('VaultContentContext', 'updateLastActivity called:', { type, userId, timestamp, isFromRealtime });
    
    // Skip realtime updates if we recently made a local update (within 2 seconds)
    // This prevents realtime from overwriting with incorrect user (e.g., created_by instead of actual updater)
    if (isFromRealtime && Date.now() - lastLocalActivityUpdateRef.current < 2000) {
      debug('VaultContentContext', 'Skipping realtime activity update - recent local update');
      return;
    }
    
    // Track local updates
    if (!isFromRealtime) {
      lastLocalActivityUpdateRef.current = Date.now();
    }
    
    const userName = userId ? await getUserDisplayName(userId) : null;
    debug('VaultContentContext', 'Setting lastActivity with userName:', userName);
    setLastActivity({
      timestamp: timestamp || new Date().toISOString(),
      userId,
      userName,
      type,
    });
  }, [getUserDisplayName]);


  const updatePdfAsset = useCallback(async (vaultPublicationId: string, url: string | null) => {
    const userId = userIdRef.current;
    if (!userId) return;

    // Optimistic update
    const previousUrl = latest.current.pdfAssetsMap[vaultPublicationId];
    setPdfAssetsMap(prev => ({ ...prev, [vaultPublicationId]: url || null }));

    const publication = latest.current.publications.find(p => p.id === vaultPublicationId);
    const publicationId = publication?.original_publication_id ?? null;

    try {
      // Also fans out to the canonical publication and every sibling vault
      // copy of the same paper in the user's other vaults, matching how
      // bibliographic fields already propagate.
      await syncDrivePdfAsset(supabase, {
        userId,
        publicationId,
        storedPdfUrl: url || null,
        originVaultPublicationId: vaultPublicationId,
      });
    } catch (error) {
      // Roll back optimistic update
      setPdfAssetsMap(prev => ({ ...prev, [vaultPublicationId]: previousUrl ?? null }));
      throw error;
    }
  }, [setPdfAssetsMap]);

  // Named edits over the content: optimistic updates, their rollbacks, local follow-ups.
  // An edit changes what the counts and the whole-vault copy hold: both refresh (#295). Through a ref,
  // as those helpers are declared below.
  const afterEditRef = useRef<(counts: boolean) => void>(() => {});
  const edits = useMemo(() => createVaultContentEdits({
    publications: (update) => { setPublications(update); afterEditRef.current(true); },
    tags: (update) => { setTags(update); afterEditRef.current(true); },
    publicationTags: (update) => { setPublicationTags(update); afterEditRef.current(true); },
  }), [setPublications, setTags, setPublicationTags]);

  // Fetch vault content - extracted as a reusable function
  const fetchVaultContent = useCallback(async () => {
    const userId = userIdRef.current;
    if (!currentVaultId || !userId) {
      debug('VaultContentContext', 'Skipping fetch - conditions not met', { hasId: !!currentVaultId, hasUser: !!userId });
      return;
    }

    // Captured once per invocation -- this is what we compare against
    // latestRequestedVaultIdRef.current below to detect staleness, not the
    // (potentially since-changed) currentVaultId closed-over variable.
    const requestedVaultId = currentVaultId;
    const isStale = () => latestRequestedVaultIdRef.current !== requestedVaultId;

    debug('VaultContentContext', 'Starting fetch for vault:', currentVaultId, 'hasCached:', hasCachedContentRef.current);
    // Only show loading if we don't have cached data for this vault
    if (!hasCachedContentRef.current) {
      setLoading(true);
    }
    setError(null);

    try {
      // The vault and the first page of its papers (#295): the list's query, a page at a time.
      // Row-level security scopes every call, so a vault the user can't read comes back empty.
      const query = latest.current.paging.query;
      const [meta, page, tagCounts] = await Promise.all([
        fetchVaultMeta(supabase, requestedVaultId),
        fetchVaultPage(supabase, requestedVaultId, query),
        fetchVaultTagCounts(supabase, requestedVaultId),
      ]);

      if (isStale()) {
        // A newer switch (e.g. rapid vault-hopping via keybinds) has already
        // moved past the vault this fetch was for. Discard the result
        // instead of clobbering whatever the newer, still-in-flight or
        // already-resolved fetch has shown.
        debug('VaultContentContext', 'Discarding stale fetch result for', requestedVaultId, 'latest requested is', latestRequestedVaultIdRef.current);
        return;
      }

      if (!meta.vault) {
        // The user can't read this vault, or it's gone: nothing to show or keep.
        clearVaultContentSnapshot(queryClient, requestedVaultId);
        removeWholeVault(queryClient, userId, requestedVaultId);
        return;
      }

      const nextPaging: VaultPaging = {
        query,
        total: page.total,
        vaultPaperCount: meta.paperCount,
        nextCursor: page.nextCursor,
        relationCounts: page.relationCounts,
        tagCounts,
      };

      // The vault and its first page, as one change to the cache.
      setVaultContentSnapshot<VaultContentCache>(queryClient, requestedVaultId, {
        currentVault: meta.vault,
        publications: page.papers,
        tags: meta.tags,
        publicationTags: page.tagLinks,
        paging: nextPaging,
        vaultShares: meta.vaultShares,
        pdfAssetsMap: page.pdfAssetsMap,
      }, userId);
      void invalidateWholeVaultQuery(queryClient, userId, requestedVaultId);

      // The vault's latest change, as the last activity, unless there's a more recent local one.
      const mostRecentActivity = meta.lastUpdate
        ? { timestamp: meta.lastUpdate.updated_at, updatedBy: meta.lastUpdate.updated_by }
        : null;
      if (mostRecentActivity && Date.now() - lastLocalActivityUpdateRef.current > 2000) {
        const activity = mostRecentActivity;
        // Who made the last update is decorative, so the vault doesn't wait for the name.
        void (activity.updatedBy ? getUserDisplayName(activity.updatedBy) : Promise.resolve(null)).then((userName) => {
          if (isStale() || Date.now() - lastLocalActivityUpdateRef.current <= 2000) return;
          setLastActivity({
            timestamp: activity.timestamp,
            userId: activity.updatedBy,
            userName,
            type: 'publication_updated', // We don't know the actual type, default to updated
          });
        }, () => {});
      }
      debug('VaultContentContext', 'Completed fetch, all state updated');
    } catch (err) {
      if (isStale()) {
        debug('VaultContentContext', 'Discarding stale fetch error for', requestedVaultId);
        return;
      }
      // On error, show toast but keep existing data (graceful degradation). The ref holds the
      // current list; this callback's own `publications` would be the stale one it closed over.
      const hasData = publicationsRef.current.length > 0;
      const message = handleError(err, 'loading vault content', hasData);
      // Only set error state if we have no cached data
      if (!hasData) {
        setError(message);
      }
    } finally {
      // Only the fetch for the currently-selected vault should control the
      // loading flag -- otherwise a slow, abandoned fetch resolving after a
      // newer one has already started could flip loading off mid-flight for
      // the vault actually being shown.
      if (!isStale()) {
        setLoading(false);
      }
      debug('VaultContentContext', 'Loading set to false');
    }
  }, [currentVaultId, getUserDisplayName, queryClient]);

  // ─── Paging (#295) ─────────────────────────────────────────────────────────
  // Requests for the list are numbered: an answer for an older query (or vault) is dropped.
  const pageRequestRef = useRef(0);

  const setQuery = useCallback((query: VaultQuery) => {
    const vaultId = latest.current.currentVaultId;
    if (sameVaultQuery(query, latest.current.paging.query)) return;
    setPaging((prev) => ({ ...prev, query }));
    if (!vaultId) return;
    const request = ++pageRequestRef.current;
    void fetchVaultPage(supabase, vaultId, query).then((page) => {
      if (request !== pageRequestRef.current || latest.current.currentVaultId !== vaultId) return;
      setPublications(page.papers);
      setPublicationTags(page.tagLinks);
      setPdfAssetsMap((prev) => ({ ...prev, ...page.pdfAssetsMap }));
      setPaging((prev) => ({ ...prev, query, total: page.total, nextCursor: page.nextCursor, relationCounts: page.relationCounts }));
    }, (err) => handleError(err, 'loading papers'));
  }, [setPaging, setPdfAssetsMap, setPublicationTags, setPublications]);

  const loadMoreRef = useRef<Promise<void> | null>(null);
  const loadPage = useCallback((limit?: number): Promise<void> => {
    if (loadMoreRef.current) return loadMoreRef.current;
    const { currentVaultId: vaultId, paging: now } = latest.current;
    if (!vaultId || !now.nextCursor) return Promise.resolve();
    const request = pageRequestRef.current;
    setLoadingMore(true);
    const run = fetchVaultPage(supabase, vaultId, now.query, now.nextCursor, limit).then((page) => {
      if (request !== pageRequestRef.current || latest.current.currentVaultId !== vaultId) return;
      const loaded = new Set(latest.current.publications.map((p) => p.id));
      const fresh = page.papers.filter((p) => !loaded.has(p.id));
      // Set now, not on the next render, so a loadAll() loop sees the new cursor right away.
      latest.current = { ...latest.current, publications: [...latest.current.publications, ...fresh], paging: { ...latest.current.paging, nextCursor: page.nextCursor } };
      setPublications((prev) => [...prev, ...page.papers.filter((p) => !prev.some((q) => q.id === p.id))]);
      setPublicationTags((prev) => [...prev, ...page.tagLinks.filter((l) => !prev.some((q) => q.id === l.id))]);
      setPdfAssetsMap((prev) => ({ ...prev, ...page.pdfAssetsMap }));
      setPaging((prev) => ({ ...prev, total: page.total, nextCursor: page.nextCursor, relationCounts: { ...prev.relationCounts, ...page.relationCounts } }));
    }, (err) => { handleError(err, 'loading more papers'); }).finally(() => {
      loadMoreRef.current = null;
      setLoadingMore(false);
    });
    loadMoreRef.current = run;
    return run;
  }, [setPaging, setPdfAssetsMap, setPublicationTags, setPublications]);
  const loadMore = useCallback(() => loadPage(), [loadPage]);
  const loadAll = useCallback(async () => {
    // Pages of 500 until the end: select all needs every match.
    let guard = 0;
    while (latest.current.paging.nextCursor && guard++ < 1000) {
      await loadPage(500);
    }
  }, [loadPage]);

  // The whole vault, for what needs every paper, in the React Query cache (#265): one load at a
  // time (React Query shares it), marked stale by any change to the vault, and loaded again at once
  // while a page wants it, showing the last copy meanwhile.
  const wholeVaultQuery = useQuery({
    ...wholeVaultQueryOptions(userId, currentVaultId ?? ''),
    enabled: wholeVaultWanted && !!currentVaultId,
  });
  const wholeVault = currentVaultId ? wholeVaultQuery.data ?? null : null;
  useEffect(() => {
    if (wholeVaultQuery.error) handleError(wholeVaultQuery.error, 'loading the vault');
  }, [wholeVaultQuery.error]);
  const invalidateWholeVault = useCallback(() => {
    const vaultId = latest.current.currentVaultId;
    if (vaultId) void invalidateWholeVaultQuery(queryClient, userIdRef.current, vaultId);
  }, [queryClient]);
  const ensureWholeVault = useCallback((): Promise<WholeVault | null> => {
    const vaultId = latest.current.currentVaultId;
    if (!vaultId) return Promise.resolve(null);
    return fetchWholeVaultQuery(queryClient, userIdRef.current, vaultId).catch((err) => {
      handleError(err, 'loading the vault');
      return null;
    });
  }, [queryClient]);

  // After papers or tag links change, the totals and tag counts come from the server again, a
  // moment later, rather than being worked out here.
  const countsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleCountsRefresh = useCallback(() => {
    if (countsTimerRef.current) clearTimeout(countsTimerRef.current);
    countsTimerRef.current = setTimeout(() => {
      countsTimerRef.current = null;
      const { currentVaultId: vaultId, paging: now } = latest.current;
      if (!vaultId) return;
      void Promise.all([
        fetchVaultMeta(supabase, vaultId),
        fetchVaultTagCounts(supabase, vaultId),
        fetchVaultPage(supabase, vaultId, now.query, null, 1),
      ]).then(([meta, tagCounts, first]) => {
        if (latest.current.currentVaultId !== vaultId) return;
        setPaging((prev) => ({ ...prev, vaultPaperCount: meta.paperCount, tagCounts, total: sameVaultQuery(prev.query, now.query) ? first.total : prev.total }));
      }, () => {});
    }, 500);
  }, [setPaging]);
  useEffect(() => () => { if (countsTimerRef.current) clearTimeout(countsTimerRef.current); }, []);
  afterEditRef.current = (counts) => {
    invalidateWholeVault();
    if (counts) scheduleCountsRefresh();
  };

  // A merge (the duplicates dialog), applied in place: the loaded papers, their tag links and pdfs,
  // and the whole-vault copy take it as the database did, and only the counts refresh. Reloading the
  // whole vault after every merge was slow on large vaults. Its realtime echoes are expected (below).
  const echoGuard = useRef(createEchoGuard());
  const applyMerge = useCallback((merged: MergeOutcome) => {
    const vaultId = latest.current.currentVaultId;
    echoGuard.current.expect([merged.survivorId, merged.loserId]);
    setPublications((prev) => mergeIntoPublications(prev, merged));
    setPublicationTags((prev) => mergeIntoTags(prev, merged));
    setPdfAssetsMap((prev) => {
      const { [merged.loserId]: loserPdf, ...rest } = prev;
      return rest[merged.survivorId] || !loserPdf ? rest : { ...rest, [merged.survivorId]: loserPdf };
    });
    if (vaultId) {
      queryClient.setQueryData<WholeVault>(wholeVaultKey(userIdRef.current, vaultId), (old) => (old ? mergeIntoWholeVault(old, merged) : old));
    }
    scheduleCountsRefresh();
  }, [setPublications, setPublicationTags, setPdfAssetsMap, queryClient, scheduleCountsRefresh]);

  // Refresh function that can be called externally
  const refreshVaultContent = useCallback(async () => {
    await fetchVaultContent();
  }, [fetchVaultContent]);

  // The latest fetchVaultContent, so the realtime channel can catch up without re-subscribing.
  const fetchVaultContentRef = useRef(fetchVaultContent);
  fetchVaultContentRef.current = fetchVaultContent;

  // Fetch vault content when vaultId changes, or on every revisit of the
  // same vault (visitNonce) -- see the comment on visitNonce above. A
  // change of user is a revisit too: see userIdRef. Only once the page has asked for the vault
  // (visitNonce > 0): the vault the provider opens on is read from the cache until then.
  useEffect(() => {
    debug('VaultContentContext', 'Effect triggered', { currentVaultId, hasUser: !!userIdRef.current });
    if (!currentVaultId || !userIdRef.current || visitNonce === 0) {
      return;
    }
    fetchVaultContent();
  }, [currentVaultId, visitNonce, fetchVaultContent]);

  const setCurrentVaultId = useCallback((vaultId: string) => {
    // Set synchronously, before any state updates below, so an in-flight
    // fetchVaultContent for a previous vault sees the new id immediately
    // (via its isStale() check) rather than only after this render commits.
    latestRequestedVaultIdRef.current = vaultId;

    // The cached content shows at once (the query reads it); only a vault with none shows the loader.
    hasCachedContentRef.current = hasVaultContentSnapshot(queryClient, vaultId, user?.id);
    // A new page of results is coming for this vault; an answer for the last one is dropped.
    pageRequestRef.current += 1;

    setCurrentVaultIdState(vaultId);
    // Force the fetch effect to re-run even if vaultId is unchanged from
    // last time (revisiting the same vault after editing it elsewhere).
    setVisitNonce(n => n + 1);
  }, [user?.id, queryClient]);

  // Set up a single real-time subscription for all vault-related changes. It depends on the user's
  // id, not the user object: the auth state hands over a new object on every token refresh, and
  // re-subscribing then dropped whatever changed in between.
  useEffect(() => {
    if (!currentVaultId || !userId) {
      debug('VaultContentContext', 'Skipping real-time subscription - no vaultId or user', { currentVaultId: !!currentVaultId, user: !!userId });
      setIsRealtimeConnected(false);
      return;
    }

    debug('VaultContentContext', 'Setting up unified real-time subscription for vault', currentVaultId);
    let joined = false;
    // This channel's events are about this vault: they go to its content, even if the page has
    // just moved on to another one.
    const bound = <K extends keyof VaultContentCache>(field: K) =>
      (update: VaultContentCache[K] | ((prev: VaultContentCache[K]) => VaultContentCache[K])) => writeContent(currentVaultId, field, update);
    const setPublications = bound('publications');
    const setPublicationTags = bound('publicationTags');
    const setTags = bound('tags');
    const setPaging = bound('paging');
    const setVaultShares = bound('vaultShares');

    // A tag link added, changed or removed, sent to this vault's topic.
    const applyPublicationTagChange = (eventType: string, newRecordIn: unknown, oldRecordIn: unknown) => {
      const newRecord = newRecordIn as PublicationTag | null;
      const oldRecord = oldRecordIn as Partial<PublicationTag> | null;
      debug('VaultContentContext', 'Received realtime update for publication tags:', eventType, newRecord ?? oldRecord);
      // Tag counts cover the whole vault, and the whole-vault copy holds every link: both refresh,
      // whether or not the paper is loaded (this topic only carries this vault's changes). A merge's
      // own re-pointed links are already in the copy (applyMerge).
      if (!echoGuard.current.isEcho(newRecord?.vault_publication_id, oldRecord?.vault_publication_id)) invalidateWholeVault();
      scheduleCountsRefresh();

      // Check if this publication tag belongs to a publication in the current vault
      const vaultPublicationId = newRecord?.vault_publication_id || oldRecord?.vault_publication_id;
      
      if (vaultPublicationId) {
        // Verify the publication belongs to this vault
        const belongsToVault = publicationsRef.current.some(p => p.id === vaultPublicationId);
        if (!belongsToVault) {
          return; // Not relevant to this vault
        }
      } else {
        // For original publication tags, check if relevant to this vault
        const publicationId = newRecord?.publication_id || oldRecord?.publication_id;
        if (!publicationId) return;
        
        // Check if any vault publication references this original
        const isRelevant = publicationsRef.current.some(p => 
          p.original_publication_id === publicationId
        );
        if (!isRelevant) return;
      }

      if (eventType === 'INSERT' && newRecord) {
        setPublicationTags(prev => {
          if (prev.some(pt => pt.id === newRecord.id)) {
            return prev;
          }
          return [...prev, newRecord];
        });
      } else if (eventType === 'UPDATE' && newRecord) {
        setPublicationTags(prev =>
          prev.map(pt =>
            pt.id === newRecord.id ? { ...pt, ...newRecord } : pt
          )
        );
      } else if (eventType === 'DELETE') {
        const deletedId = oldRecord?.id;
        if (deletedId) {
          setPublicationTags(prev => prev.filter(pt => pt.id !== deletedId));
        }
      }
    };

    // A relation added, changed or removed, sent to this vault's topic.
    const applyRelationChange = (eventType: string, newRecordIn: unknown, oldRecordIn: unknown) => {
      const newRecord = newRecordIn as RelationRecord | null;
      const oldRecord = oldRecordIn as RelationRecord | null;
      debug('VaultContentContext', 'Received realtime update for publication relations:', eventType, newRecord ?? oldRecord);

      // Check if this relation involves publications in the current vault
      const pubId = newRecord?.publication_id || oldRecord?.publication_id;
      const relatedPubId = newRecord?.related_publication_id || oldRecord?.related_publication_id;
      
      const isRelevant = publicationsRef.current.some(p => 
        p.id === pubId || 
        p.id === relatedPubId ||
        p.original_publication_id === pubId ||
        p.original_publication_id === relatedPubId
      );

      if (!isRelevant) return;

      // The loaded papers' relation counts follow the change (#295); the whole-vault copy, which
      // holds the relations themselves, loads again when next needed (unless it's a merge's own echo).
      if (!echoGuard.current.isEcho(pubId, relatedPubId)) invalidateWholeVault();
      const relationId = newRecord?.id ?? oldRecord?.id;
      const step = eventType === 'INSERT' ? 1 : eventType === 'DELETE' ? -1 : 0;
      if (!step || !relationId) return;
      // Each relation counts once, however often its event arrives.
      const key = `${eventType}:${relationId}`;
      if (countedRelationEvents.has(key)) return;
      countedRelationEvents.add(key);
      const loaded = new Set(publicationsRef.current.map((p) => p.id));
      setPaging((prev) => {
        const relationCounts = { ...prev.relationCounts };
        for (const end of [pubId, relatedPubId]) {
          if (end && loaded.has(end)) relationCounts[end] = Math.max(0, (relationCounts[end] ?? 0) + step);
        }
        return { ...prev, relationCounts };
      });
    };
    const countedRelationEvents = new Set<string>();

    // A bulk edit (the vault health check's apply, a script through the API) sends one UPDATE per
    // paper. Applying each on its own re-rendered the whole vault hundreds of times in a row and froze
    // the page; they're gathered and applied together instead, about every 100 ms.
    const pendingUpdates = new Map<string, VaultPublicationRecord>();
    let latestUpdate: VaultPublicationRecord | null = null;
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const flushUpdates = () => {
      flushTimer = null;
      if (pendingUpdates.size === 0) return;
      const batch = new Map(pendingUpdates);
      pendingUpdates.clear();
      // Merge onto the existing record before formatting: Postgres's logical replication can omit
      // unchanged TOASTed columns (e.g. large `notes`) from the payload when a different column is
      // updated, and formatting the raw payload alone would wipe those fields locally.
      setPublications(prev => prev.map(pub => {
        const record = batch.get(pub.id);
        return record ? formatVaultPublication({ ...pub, ...record } as VaultPublicationRecord) : pub;
      }));
      if (latestUpdate) {
        // Track activity - use updated_by if available (new field), fallback to created_by
        const updaterId = latestUpdate.updated_by || latestUpdate.created_by;
        updateLastActivity('publication_updated', updaterId, latestUpdate.updated_at, true);
        latestUpdate = null;
      }
    };

    const channel = supabase
      .channel(`vault-content-sync-${currentVaultId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'vault_publications',
          filter: `vault_id=eq.${currentVaultId}`,
        },
        async (payload) => {
          debug('VaultContentContext', 'Received realtime update for vault publications:', payload);
          const eventType = payload.eventType;
          const newRecord = payload.new as VaultPublicationRecord;
          const oldRecord = payload.old as Partial<VaultPublicationRecord>;

          if (eventType === 'INSERT') {
            // A paper added elsewhere goes to the top of a list showing every paper, newest first.
            // Under a search, filters or another sort it may not belong on the loaded pages; there
            // only the counts follow (#295).
            const { query } = latest.current.paging;
            const newestFirst = !query.search.trim() && query.filters.length === 0 && query.sortBy === 'created' && query.sortDirection === 'desc';
            if (newestFirst) {
              setPublications(prev => {
                // Check if we already have this publication
                if (prev.some(p => p.id === newRecord.id)) {
                  return prev;
                }
                return [formatVaultPublication(newRecord), ...prev];
              });
            }
            invalidateWholeVault();
            scheduleCountsRefresh();
            // Track activity (from realtime)
            updateLastActivity('publication_added', newRecord.created_by, newRecord.created_at, true);
          } else if (eventType === 'UPDATE') {
            // Gathered and applied with the others in this window (flushUpdates).
            pendingUpdates.set(newRecord.id, { ...(pendingUpdates.get(newRecord.id) ?? {}), ...newRecord });
            latestUpdate = newRecord;
            if (!flushTimer) flushTimer = setTimeout(flushUpdates, 100);
            if (!echoGuard.current.isEcho(newRecord.id)) invalidateWholeVault();
          } else if (eventType === 'DELETE') {
            // Remove publication
            const deletedId = oldRecord?.id;
            if (!echoGuard.current.isEcho(deletedId)) invalidateWholeVault();
            scheduleCountsRefresh();
            if (deletedId) {
              setPublications(prev => prev.filter(pub => pub.id !== deletedId));
              // Also remove associated publication tags
              setPublicationTags(prev => prev.filter(pt => 
                pt.vault_publication_id !== deletedId && pt.publication_id !== deletedId
              ));
              // Track activity - use updated_by if available for who deleted it
              const deleterId = oldRecord.updated_by || oldRecord.created_by || null;
              updateLastActivity('publication_removed', deleterId, undefined, true);
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          // Only catches vault-scoped tag changes -- a user-scoped tag (see
          // the fetch above) edited elsewhere while this vault is open won't
          // live-update here; Supabase Realtime's filter string can't express
          // "vault_id = X OR user_id = Y", and a second subscription just for
          // that is more than this is worth right now. Known, minor gap.
          table: 'tags',
          filter: `vault_id=eq.${currentVaultId}`,
        },
        async (payload) => {
          debug('VaultContentContext', 'Received realtime update for tags:', payload);
          const eventType = payload.eventType;
          const newRecord = payload.new as Tag;
          const oldRecord = payload.old as Partial<Tag>;

          if (eventType === 'INSERT') {
            setTags(prev => {
              // Dedupe by ID (skip if already present)
              if (prev.some(t => t.id === newRecord.id)) {
                return prev;
              }
              // Dedupe by name within same vault to handle race between
              // optimistic create (temp ID) and realtime INSERT (server ID)
              const tempMatch = prev.find(t =>
                t.name === newRecord.name &&
                t.vault_id === newRecord.vault_id &&
                t.id.startsWith('temp_')
              );
              if (tempMatch) {
                // Replace the temp tag with the real server record
                return prev.map(t => t.id === tempMatch.id ? newRecord : t);
              }
              // Also dedupe by exact name+vault to prevent duplicates from concurrent clients
              const nameMatch = prev.find(t =>
                t.name.toLowerCase() === newRecord.name.toLowerCase() &&
                t.vault_id === newRecord.vault_id &&
                !t.id.startsWith('temp_')
              );
              if (nameMatch) {
                // Keep the existing one, ignore the duplicate
                return prev;
              }
              return [...prev, newRecord];
            });
            // Track activity
            updateLastActivity('tag_added', newRecord.user_id, newRecord.created_at, true);
          } else if (eventType === 'UPDATE') {
            setTags(prev =>
              prev.map(tag =>
                tag.id === newRecord.id ? { ...tag, ...newRecord } : tag
              )
            );
            // Track activity
            // Tags have no updated_at: the change happened now.
            updateLastActivity('tag_updated', newRecord.user_id, undefined, true);
          } else if (eventType === 'DELETE') {
            const deletedId = oldRecord?.id;
            if (deletedId) {
              setTags(prev => prev.filter(tag => tag.id !== deletedId));
              // Also remove associated publication tags
              setPublicationTags(prev => prev.filter(pt => pt.tag_id !== deletedId));
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'vault_shares',
          filter: `vault_id=eq.${currentVaultId}`,
        },
        async (payload) => {
          debug('VaultContentContext', 'Received realtime update for vault shares:', payload);
          const eventType = payload.eventType;
          const newRecord = payload.new as VaultShare;
          const oldRecord = payload.old as Partial<VaultShare>;

          if (eventType === 'INSERT') {
            setVaultShares(prev => {
              if (prev.some(s => s.id === newRecord.id)) {
                return prev;
              }
              return [...prev, newRecord];
            });
          } else if (eventType === 'UPDATE') {
            setVaultShares(prev =>
              prev.map(share =>
                share.id === newRecord.id ? { ...share, ...newRecord } : share
              )
            );
          } else if (eventType === 'DELETE') {
            const deletedId = oldRecord?.id;
            if (deletedId) {
              setVaultShares(prev => prev.filter(share => share.id !== deletedId));
            }
          }
        }
      )
      .subscribe((status, err) => {
        setIsRealtimeConnected(status === 'SUBSCRIBED');
        if (status === 'SUBSCRIBED') {
          // Changes made while the channel was down are never delivered, so after a re-join
          // (the connection dropped and came back) the vault is fetched again to catch up.
          if (joined) void fetchVaultContentRef.current();
          joined = true;
        }
        if (err) {
          logError('VaultContentContext', 'Realtime subscription error:', err);
        }
      });

    // Tag links and relations have no vault column, so Postgres Changes can't filter them: every
    // change the user could see, in any vault, used to reach this page. The database sends this
    // vault's to a private topic instead, which only its viewers may join (#259).
    const vaultChannel = supabase.channel(`vault:${currentVaultId}`, { config: { private: true } });
    for (const event of ['INSERT', 'UPDATE', 'DELETE'] as const) {
      vaultChannel.on('broadcast', { event }, ({ payload }) => {
        const change = payload as { table?: string; record?: unknown; old_record?: unknown };
        if (change.table === 'publication_tags') applyPublicationTagChange(event, change.record, change.old_record);
        else if (change.table === 'publication_relations') applyRelationChange(event, change.record, change.old_record);
      });
    }
    vaultChannel.subscribe((status, err) => {
      if (err) logError('VaultContentContext', 'Realtime vault topic error:', err);
    });

    return () => {
      // Updates still waiting belong to the vault being left; the next one loads fresh.
      if (flushTimer) clearTimeout(flushTimer);
      setIsRealtimeConnected(false);
      supabase.removeChannel(channel);
      supabase.removeChannel(vaultChannel);
    };
  }, [currentVaultId, userId, updateLastActivity, invalidateWholeVault, scheduleCountsRefresh, writeContent]);

  const state = useMemo<VaultContentState>(() => ({
    currentVault, publications, tags, publicationTags, paging, loadingMore, wholeVault, loading, error, lastActivity, pdfAssetsMap,
  }), [currentVault, publications, tags, publicationTags, paging, loadingMore, wholeVault, loading, error, lastActivity, pdfAssetsMap]);
  const status = useMemo<VaultContentStatus>(
    () => ({ vaultShares, isRealtimeConnected }),
    [vaultShares, isRealtimeConnected],
  );
  const actions = useMemo<VaultContentActions>(() => ({
    ...edits, applyMerge, setCurrentVaultId, refreshVaultContent, updateCurrentVault, updateLastActivity, updatePdfAsset,
    setQuery, loadMore, loadAll, ensureWholeVault, setWholeVaultWanted,
  }), [edits, applyMerge, setCurrentVaultId, refreshVaultContent, updateCurrentVault, updateLastActivity, updatePdfAsset, setQuery, loadMore, loadAll, ensureWholeVault]);

  return (
    <VaultContentActionsContext.Provider value={actions}>
      <VaultContentStatusContext.Provider value={status}>
        <VaultContentStateContext.Provider value={state}>
          {children}
        </VaultContentStateContext.Provider>
      </VaultContentStatusContext.Provider>
    </VaultContentActionsContext.Provider>
  );
}

function useRequired<T>(context: Context<T | undefined>, hook: string): T {
  const value = useContext(context);
  if (value === undefined) {
    throw new Error(`${hook} must be used within a VaultContentProvider`);
  }
  return value;
}

/** What the vault page shows. Re-renders when that content changes. */
// eslint-disable-next-line react-refresh/only-export-components
export function useVaultContent(): VaultContentState {
  return useRequired(VaultContentStateContext, 'useVaultContent');
}

/** The vault's shares and the realtime connection. */
// eslint-disable-next-line react-refresh/only-export-components
export function useVaultContentStatus(): VaultContentStatus {
  return useRequired(VaultContentStatusContext, 'useVaultContentStatus');
}

/** The actions that change the vault's content. Never re-renders for the content changing. */
// eslint-disable-next-line react-refresh/only-export-components
export function useVaultContentActions(): VaultContentActions {
  return useRequired(VaultContentActionsContext, 'useVaultContentActions');
}
