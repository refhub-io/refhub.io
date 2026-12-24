// "All papers" a page at a time (#295, step 4), through the database functions in
// supabase/migrations/20261212000000_library_paging.sql. They build the list (library papers, and
// vault copies standing in for those the user can't read), then search, filter, sort and page it,
// with the vault list's rules.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Publication, PublicationRelation, PublicationTag, Tag, Vault } from '@/types/database';
import { filterDashboardTags } from '@/lib/dashboardTagScope';
import type { PublicationFilter } from '@/types/filters';
import { formatLibraryCopy, type RawVaultPublicationRow, type VaultPublicationLink } from '@/lib/publicationAggregate';
import { fetchAllRowsForIds } from '@/lib/fetchAllRows';
import type { PaperRow } from '@/lib/paperRows';
import { findDuplicate } from '@/lib/dupeDetection';
import { completeFilters, DEFAULT_VAULT_QUERY, fetchRelationsForPapers, VAULT_PAGE_SIZE, type VaultCursor, type VaultQuery } from '@/lib/vaultPaging';
import { fromJson, toJson } from '@/lib/json';


export interface LibraryPage {
  papers: Publication[];
  /** Entry id to its tag ids, its vault ids, and its vault copies' ids. */
  tagsMap: Record<string, string[]>;
  vaultsMap: Record<string, string[]>;
  copiesMap: Record<string, string[]>;
  /** Entry id to the row it is: a library paper, or a vault copy (and the library paper behind it). */
  rowsMap: Record<string, PaperRow>;
  /** Entry id to how many relations it, or any of its copies, has. */
  relationCounts: Record<string, number>;
  /** Entry id to its stored Drive PDF. */
  pdfAssetsMap: Record<string, string | null>;
  /** Every entry matching the query, not only this page's. */
  total: number;
  nextCursor: VaultCursor | null;
}

interface RawLibraryPage {
  /** A library record (your own paper) or a copy in a vault, told apart by is_library_record. */
  papers: ((Publication & { is_library_record: true }) | (RawVaultPublicationRow & { is_library_record: false }))[];
  tags: Record<string, string[]>;
  vaults: Record<string, string[]>;
  copies: Record<string, string[]>;
  relation_counts: Record<string, number>;
  pdf_assets?: { publication_id: string | null; vault_publication_id: string | null; stored_pdf_url: string | null }[];
  total: number;
  next_cursor: VaultCursor | null;
}

/** Which row each entry is, as the server says (is_library_record), so no write has to ask. */
function toRowsMap(rows: RawLibraryPage['papers']): Record<string, PaperRow> {
  return Object.fromEntries(rows.map((row) => [row.id, row.is_library_record
    ? { vaultCopy: false, originalId: null }
    : { vaultCopy: true, originalId: row.original_publication_id ?? null }]));
}

/** An entry as the list shows it: a library paper's row as it is, a vault copy shaped by formatLibraryCopy. */
function toEntry(row: RawLibraryPage['papers'][number]): Publication {
  if (row.is_library_record) {
    const { is_library_record: _record, ...paper } = row;
    return paper;
  }
  const { is_library_record: _copy, ...copy } = row;
  return formatLibraryCopy(copy);
}

/**
 * The page's stored Drive PDFs, as the list keys them: a library paper's own under its id, a vault
 * copy's under the copy's id. They come with the page (list_library_papers' pdf_assets).
 */
function toPdfAssetsMap(rows: RawLibraryPage['pdf_assets']): Record<string, string | null> {
  const map: Record<string, string | null> = {};
  for (const row of rows ?? []) {
    const key = row.vault_publication_id ?? row.publication_id;
    if (key) map[key] = row.stored_pdf_url ?? null;
  }
  return map;
}

export async function fetchLibraryPage(
  supabase: SupabaseClient,
  query: VaultQuery,
  after: VaultCursor | null = null,
  limit = VAULT_PAGE_SIZE,
): Promise<LibraryPage> {
  const { data, error } = await supabase.rpc('list_library_papers', {
    p_query: query.search.trim() || null,
    p_filters: toJson(completeFilters(query.filters)),
    p_sort: query.sortBy,
    p_direction: query.sortDirection,
    p_after: toJson(after),
    p_limit: limit,
  });
  if (error) throw error;
  const raw = fromJson<RawLibraryPage>(data);
  const papers = (raw.papers ?? []).map(toEntry);
  return {
    papers,
    tagsMap: raw.tags ?? {},
    vaultsMap: raw.vaults ?? {},
    copiesMap: raw.copies ?? {},
    rowsMap: toRowsMap(raw.papers ?? []),
    relationCounts: raw.relation_counts ?? {},
    pdfAssetsMap: toPdfAssetsMap(raw.pdf_assets),
    total: raw.total ?? 0,
    nextCursor: raw.next_cursor ?? null,
  };
}

/** Every entry matching the query: "select all", export and bulk actions. */
export async function fetchLibraryPaperIds(supabase: SupabaseClient, query: VaultQuery): Promise<string[]> {
  const { data, error } = await supabase.rpc('library_paper_ids', {
    p_query: query.search.trim() || null,
    p_filters: toJson(completeFilters(query.filters)),
  });
  if (error) throw error;
  return (data as string[] | null) ?? [];
}

/** Tag id to how many entries carry it: over the whole library, or over the entries these rules match. */
export async function fetchLibraryTagCounts(supabase: SupabaseClient, filters: PublicationFilter[] = []): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc('library_tag_counts', { p_filters: toJson(completeFilters(filters)) });
  if (error) throw error;
  return (data as Record<string, number> | null) ?? {};
}

/** The vault copies with these ids, and which vault each is in: where a paper to delete is. */
export async function fetchCopyLinks(supabase: SupabaseClient, copyIds: string[]): Promise<VaultPublicationLink[]> {
  const { data, error } = await fetchAllRowsForIds<VaultPublicationLink>(copyIds, (ids, from, to) => (
    supabase.from('vault_publications').select('id, vault_id, original_publication_id').in('id', ids).order('id').range(from, to)
  ));
  if (error) throw error;
  return data;
}

export interface LibraryFilterCounts {
  /** Each set's count, in order. */
  counts: number[];
  /** Entries at least one set matches, each once. */
  any: number;
}

/** How many entries match each set of rules (smart collections). Half-written rules are left out, as for the list. */
export async function fetchLibraryFilterCounts(supabase: SupabaseClient, filterSets: PublicationFilter[][]): Promise<LibraryFilterCounts> {
  if (filterSets.length === 0) return { counts: [], any: 0 };
  const { data, error } = await supabase.rpc('library_filter_counts', {
    p_filter_sets: toJson(filterSets.map(completeFilters)),
  });
  if (error) throw error;
  const raw = data as Partial<LibraryFilterCounts> | null;
  return { counts: raw?.counts ?? [], any: raw?.any ?? 0 };
}

/**
 * The tags "all papers" and smart collections offer: the user's personal tags and those of their
 * own and shared vaults (get_library()'s scope), filtered as the dashboard filters them, by name.
 */
export async function fetchLibraryTags(
  supabase: SupabaseClient,
  scope: { userId: string; ownedVaults: Vault[]; sharedVaultIds: string[] },
): Promise<Tag[]> {
  const vaultIds = [...scope.ownedVaults.map((v) => v.id), ...scope.sharedVaultIds];
  const personal = `and(user_id.eq.${scope.userId},vault_id.is.null)`;
  const { data, error } = await supabase
    .from('tags')
    .select('*')
    .or(vaultIds.length > 0 ? `${personal},vault_id.in.(${vaultIds.join(',')})` : personal);
  if (error) throw error;
  const scoped = filterDashboardTags((data ?? []) as Tag[], scope);
  return Array.from(new Map(scoped.map((tag) => [tag.id, tag])).values()).sort((a, b) => a.name.localeCompare(b.name));
}

export interface MatchCandidates {
  /** Item key to its candidates, best first. */
  candidatesFor: (key: string) => Publication[];
  /** Candidate entry id to its vault ids and tag ids, for the suggestions. */
  vaultsMap: Record<string, string[]>;
  tagsMap: Record<string, string[]>;
  /** Whether a candidate is a vault copy with no library record (forks, API imports), not a library record. */
  isVaultCopy: (id: string) => boolean;
}

/**
 * Library papers that might match incoming ones (library_match_candidates()): the same DOI, a
 * title word or an author's last name in common. The browser scores only these, with the same
 * code it ran over the whole library (dupeDetection, inboxSuggestions).
 */
export async function fetchMatchCandidates(
  supabase: SupabaseClient,
  items: { key: string; title?: string | null; authors?: string[] | null; doi?: string | null }[],
): Promise<MatchCandidates> {
  if (items.length === 0) return { candidatesFor: () => [], vaultsMap: {}, tagsMap: {}, isVaultCopy: () => false };
  const { data, error } = await supabase.rpc('library_match_candidates', {
    p_items: toJson(items.map((item) => ({ key: item.key, title: item.title ?? null, authors: item.authors ?? [], doi: item.doi ?? null }))),
  });
  if (error) throw error;
  const raw = fromJson<{
    candidates: Record<string, string[]>;
    papers: RawLibraryPage['papers'];
    tags: Record<string, string[]>;
    vaults: Record<string, string[]>;
  }>(data);
  const byId = new Map((raw.papers ?? []).map((row) => { const paper = toEntry(row); return [paper.id, paper] as const; }));
  return {
    candidatesFor: (key) => (raw.candidates?.[key] ?? []).map((id) => byId.get(id)).filter((p): p is Publication => p != null),
    vaultsMap: raw.vaults ?? {},
    tagsMap: raw.tags ?? {},
    isVaultCopy: (id) => (raw.papers ?? []).some((row) => row.id === id && !row.is_library_record),
  };
}

/** The titles of these papers: library papers or vault copies, by id. */
export async function fetchPaperTitles(supabase: SupabaseClient, ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const [library, copies] = await Promise.all([
    fetchAllRowsForIds<{ id: string; title: string }>(ids, (chunk, from, to) => supabase.from('publications').select('id, title').in('id', chunk).order('id').range(from, to)),
    fetchAllRowsForIds<{ id: string; title: string }>(ids, (chunk, from, to) => supabase.from('vault_publications').select('id, title').in('id', chunk).order('id').range(from, to)),
  ]);
  if (library.error) throw library.error;
  if (copies.error) throw copies.error;
  return Object.fromEntries([...library.data, ...copies.data].map((row) => [row.id, row.title]));
}

/** Items per candidate lookup: a BibTeX import can bring hundreds. */
const MATCH_BATCH = 100;

/**
 * For each paper, the library paper it duplicates, or null (#295): the add and import dialogs'
 * check. The server finds candidates (fetchMatchCandidates) and findDuplicate scores them, as it
 * scored the whole library before.
 */
export async function findLibraryDuplicates(supabase: SupabaseClient, papers: Partial<Publication>[]): Promise<(Publication | null)[]> {
  const results: (Publication | null)[] = [];
  for (let start = 0; start < papers.length; start += MATCH_BATCH) {
    const batch = papers.slice(start, start + MATCH_BATCH);
    const { candidatesFor } = await fetchMatchCandidates(supabase, batch.map((paper, i) => ({
      key: String(start + i), title: paper.title, authors: paper.authors, doi: paper.doi,
    })));
    batch.forEach((paper, i) => {
      results.push(findDuplicate(paper, candidatesFor(String(start + i)))?.publication ?? null);
    });
  }
  return results;
}

/**
 * The whole library, for what needs every paper: the dashboard's analytics and finding
 * duplicates (#295). get_library() returned it as raw rows; this reads the "all papers" pages
 * (500 at a time) and puts everything in terms of the list's entries: a tag link per entry and
 * tag, and each relation between the entries its two papers belong to (an entry, or one of its
 * vault copies). `links` are the vault copies, with their vaults, for merging duplicates.
 */
export interface WholeLibrary {
  publications: Publication[];
  publicationTags: PublicationTag[];
  relations: PublicationRelation[];
  links: VaultPublicationLink[];
}

export async function fetchWholeLibrary(supabase: SupabaseClient): Promise<WholeLibrary> {
  const publications: Publication[] = [];
  const tagsMap: Record<string, string[]> = {};
  const copiesMap: Record<string, string[]> = {};
  let after: VaultCursor | null = null;
  do {
    const page: LibraryPage = await fetchLibraryPage(supabase, DEFAULT_VAULT_QUERY, after, 500);
    publications.push(...page.papers);
    Object.assign(tagsMap, page.tagsMap);
    Object.assign(copiesMap, page.copiesMap);
    after = page.nextCursor;
  } while (after);

  // Each paper id (an entry's, or one of its copies') to its entry.
  const entryOf = new Map<string, string>();
  for (const pub of publications) {
    entryOf.set(pub.id, pub.id);
    for (const copyId of copiesMap[pub.id] ?? []) entryOf.set(copyId, pub.id);
  }
  const copyIds = Object.values(copiesMap).flat();
  const [links, rawRelations] = await Promise.all([
    fetchCopyLinks(supabase, [...new Set(copyIds)]),
    fetchRelationsForPapers(supabase, [...entryOf.keys()]),
  ]);

  const relations: PublicationRelation[] = [];
  const seen = new Set<string>();
  for (const rel of rawRelations) {
    const from = entryOf.get(rel.publication_id);
    const to = entryOf.get(rel.related_publication_id);
    if (!from || !to || from === to || seen.has(rel.id)) continue;
    seen.add(rel.id);
    relations.push({ ...rel, publication_id: from, related_publication_id: to });
  }
  const publicationTags = Object.entries(tagsMap).flatMap(([entryId, tagIds]) => tagIds.map((tagId) => ({
    id: `${entryId}:${tagId}`, publication_id: entryId, vault_publication_id: null, tag_id: tagId,
  })));
  return { publications, publicationTags, relations, links };
}
