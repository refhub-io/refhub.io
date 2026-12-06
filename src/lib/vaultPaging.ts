// A vault's papers a page at a time (#295), through the database functions in
// supabase/migrations/20261210000000_vault_paging.sql. Search, filters and sorting run there, over
// the whole vault; the page carries its own tag links, relation counts and stored PDFs.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Publication, PublicationRelation, PublicationTag, Tag, Vault, VaultShare } from '@/types/database';
import type { PublicationFilter } from '@/types/filters';
import type { SortDirection, SortField } from '@/types/sorting';
import type { Json } from '@/integrations/supabase/types';
import { formatVaultPublication } from '@/lib/formatVaultPublication';
import { buildPdfAssetsMap } from '@/lib/vaultContent';

export const VAULT_PAGE_SIZE = 100;
/** Rows per call when reading a set PostgREST caps at 1000 rows. */
const RELATION_RANGE = 1000;

/** What the list shows: the search box, the filter rules and the sort. */
export interface VaultQuery {
  search: string;
  filters: PublicationFilter[];
  sortBy: SortField;
  sortDirection: SortDirection;
}

export const DEFAULT_VAULT_QUERY: VaultQuery = { search: '', filters: [], sortBy: 'created', sortDirection: 'desc' };

/** The list's sort and filters as last chosen (useViewSettingsPersistence), so the first page loads in that order. */
export function persistedVaultQuery(): VaultQuery {
  try {
    const stored = JSON.parse(localStorage.getItem('refhub-view-settings') ?? '{}') as { sortBy?: SortField; sortDirection?: SortDirection; filters?: VaultQuery['filters'] };
    return { search: '', filters: stored.filters ?? [], sortBy: stored.sortBy ?? 'created', sortDirection: stored.sortDirection ?? 'desc' };
  } catch {
    return DEFAULT_VAULT_QUERY;
  }
}


/** Where the next page starts: the last row's sort key and id. */
export type VaultCursor = { k: string | null; id: string };

export interface VaultPage {
  papers: Publication[];
  tagLinks: PublicationTag[];
  /** Paper id to how many relations it has. */
  relationCounts: Record<string, number>;
  pdfAssetsMap: Record<string, string | null>;
  /** Every paper matching the query, not only this page's. */
  total: number;
  nextCursor: VaultCursor | null;
}

interface StoredPdfRow { publication_id: string | null; vault_publication_id: string | null; stored_pdf_url: string | null }

interface RawPage {
  papers: Record<string, unknown>[];
  tag_links: PublicationTag[];
  relation_counts: Record<string, number>;
  pdf_assets: StoredPdfRow[];
  total: number;
  next_cursor: VaultCursor | null;
}

/** Whether two queries ask for the same papers in the same order. */
export function sameVaultQuery(a: VaultQuery, b: VaultQuery): boolean {
  return a.search.trim() === b.search.trim() && a.sortBy === b.sortBy && a.sortDirection === b.sortDirection
    && JSON.stringify(a.filters) === JSON.stringify(b.filters);
}

/** Only rules with a value (or one that needs none) go to the server; half-written ones would match nothing. */
export function completeFilters(filters: PublicationFilter[]): PublicationFilter[] {
  return filters.filter((f) => f.operator === 'is_empty' || f.operator === 'is_not_empty' || String(f.value ?? '').trim() !== '');
}

export async function fetchVaultPage(
  supabase: SupabaseClient,
  vaultId: string,
  query: VaultQuery,
  after: VaultCursor | null = null,
  limit = VAULT_PAGE_SIZE,
): Promise<VaultPage> {
  const { data, error } = await supabase.rpc('list_vault_papers', {
    p_vault_id: vaultId,
    p_query: query.search.trim() || null,
    p_filters: completeFilters(query.filters) as unknown as Json,
    p_sort: query.sortBy,
    p_direction: query.sortDirection,
    p_after: after as unknown as Json,
    p_limit: limit,
  });
  if (error) throw error;
  const raw = data as unknown as RawPage;
  const papers = (raw.papers ?? []).map((row) => formatVaultPublication(row as Parameters<typeof formatVaultPublication>[0]));
  return {
    papers,
    tagLinks: raw.tag_links ?? [],
    relationCounts: raw.relation_counts ?? {},
    pdfAssetsMap: buildPdfAssetsMap(papers, raw.pdf_assets ?? []),
    total: raw.total ?? 0,
    nextCursor: raw.next_cursor ?? null,
  };
}

/** Every paper matching the query: "select all", export and bulk actions. */
export async function fetchVaultPaperIds(supabase: SupabaseClient, vaultId: string, query: VaultQuery): Promise<string[]> {
  const { data, error } = await supabase.rpc('vault_paper_ids', {
    p_vault_id: vaultId,
    p_query: query.search.trim() || null,
    p_filters: completeFilters(query.filters) as unknown as Json,
  });
  if (error) throw error;
  return (data as string[] | null) ?? [];
}

/** How many of the vault's papers carry each tag, over the whole vault. */
export async function fetchVaultTagCounts(supabase: SupabaseClient, vaultId: string): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc('vault_tag_counts', { p_vault_id: vaultId });
  if (error) throw error;
  return (data as Record<string, number> | null) ?? {};
}

export interface VaultMeta {
  vault: Vault | null;
  tags: Tag[];
  vaultShares: VaultShare[];
  /** Every paper in the vault. */
  paperCount: number;
  /** The most recently updated paper's update, for "last activity". */
  lastUpdate: { updated_at: string; updated_by: string | null } | null;
}

/** The vault, its tags (and the caller's personal ones) and its shares. */
export async function fetchVaultMeta(supabase: SupabaseClient, vaultId: string): Promise<VaultMeta> {
  const { data, error } = await supabase.rpc('get_vault_meta', { p_vault_id: vaultId });
  if (error) throw error;
  const raw = (data ?? {}) as {
    vault: Vault | null; tags: Tag[] | null; vault_shares: VaultShare[] | null;
    paper_count?: number; last_update?: { updated_at: string; updated_by: string | null } | null;
  };
  return {
    vault: raw.vault ?? null, tags: raw.tags ?? [], vaultShares: raw.vault_shares ?? [],
    paperCount: raw.paper_count ?? 0, lastUpdate: raw.last_update ?? null,
  };
}

/**
 * Every paper in the vault, newest first, a page of 500 at a time: for editors that list them all
 * (the sections editor). A plain select stops at PostgREST's 1000 rows, silently.
 */
export async function fetchAllVaultPapers(supabase: SupabaseClient, vaultId: string): Promise<Publication[]> {
  const papers: Publication[] = [];
  let after: VaultCursor | null = null;
  do {
    const page: VaultPage = await fetchVaultPage(supabase, vaultId, DEFAULT_VAULT_QUERY, after, 500);
    papers.push(...page.papers);
    after = page.nextCursor;
  } while (after);
  return papers;
}

export interface WholeVault {
  publications: Publication[];
  publicationTags: PublicationTag[];
  publicationRelations: PublicationRelation[];
  pdfAssetsMap: Record<string, string | null>;
}

/**
 * The whole vault, for what needs every paper (analytics, the health check, the discover dialog,
 * linking papers): pages of 500, then the relations among them. Only when one of those opens.
 */
export async function fetchWholeVault(supabase: SupabaseClient, vaultId: string): Promise<WholeVault> {
  const publications: Publication[] = [];
  const publicationTags: PublicationTag[] = [];
  let pdfAssetsMap: Record<string, string | null> = {};
  let after: VaultCursor | null = null;
  do {
    const page: VaultPage = await fetchVaultPage(supabase, vaultId, DEFAULT_VAULT_QUERY, after, 500);
    publications.push(...page.papers);
    publicationTags.push(...page.tagLinks);
    pdfAssetsMap = { ...pdfAssetsMap, ...page.pdfAssetsMap };
    after = page.nextCursor;
  } while (after);
  const publicationRelations = await fetchRelationsForPapers(supabase, publications.map((p) => p.id));
  return { publications, publicationTags, publicationRelations, pdfAssetsMap };
}

/**
 * Every relation touching these papers (relations_for_papers). PostgREST returns at most 1000 rows
 * per call, silently: they're read a range at a time.
 */
export async function fetchRelationsForPapers(supabase: SupabaseClient, ids: string[]): Promise<PublicationRelation[]> {
  const relations: PublicationRelation[] = [];
  for (let from = 0; ids.length > 0; from += RELATION_RANGE) {
    const { data, error } = await supabase
      .rpc('relations_for_papers', { p_publication_ids: ids })
      .order('id')
      .range(from, from + RELATION_RANGE - 1);
    if (error) throw error;
    const rows = (data as PublicationRelation[] | null) ?? [];
    relations.push(...rows);
    if (rows.length < RELATION_RANGE) break;
  }
  return relations;
}

/** What a paged list needs from its page (PublicationList's server mode). */
export interface PagedListSource {
  /** Papers matching the current query, not only the loaded ones. */
  total: number;
  hasMore: boolean;
  loadingMore: boolean;
  /** Loads the next page. */
  loadMore: () => void;
  /** Loads every remaining page of the current results (select all). */
  loadAll: () => Promise<void>;
  /** The list's search, filters or sort changed. */
  onQueryChange: (query: VaultQuery) => void;
  /** Tag id to paper count, over the whole scope. */
  tagCounts?: Record<string, number>;
}
