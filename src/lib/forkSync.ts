import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { fetchAllRows, fetchAllRowsForIds } from '@/lib/fetchAllRows';
import { md5 } from '@/lib/md5';
import { BIBLIOGRAPHIC_FIELDS, type BibliographicField } from '@/lib/publicationSync';

/**
 * Sync a fork from its original (#297): what the original changed since the fork's baseline, for
 * its editor to accept or reject. The review is worked out here from what the editor can read;
 * apply_fork_sync() applies the decisions, re-reading the original itself.
 */

export type FieldValue = string | number | boolean | string[] | null;

export interface ForkRow { id: string; original_publication_id: string | null; created_at: string; [field: string]: unknown }
export interface ForkTag { id: string; name: string; parent_id: string | null; color?: string | null; created_at?: string }
export interface ForkAssignment { vault_publication_id: string | null; tag_id: string }
export interface ForkRelation { publication_id: string; related_publication_id: string; relation_type: string }
export interface ForkBaseline { vault_publication_id: string; fields: Record<string, unknown>; tags: unknown }
export interface ForkSyncState { synced_at?: string; known_papers?: string[]; relations?: [string, string, string][]; declined_papers?: string[]; backfilled?: boolean }

export interface ForkSyncSnapshot {
  forkRows: ForkRow[];
  originalRows: ForkRow[];
  baselines: ForkBaseline[];
  forkTags: ForkTag[];
  originalTags: ForkTag[];
  forkAssignments: ForkAssignment[];
  originalAssignments: ForkAssignment[];
  forkRelations: ForkRelation[];
  originalRelations: ForkRelation[];
  syncBaseline: ForkSyncState;
}

/** uncertain: the fork was set up after the fact (its baseline is its own values), so this may be its own edit. */
export interface ForkFieldChange { field: BibliographicField; baseline: FieldValue; original: FieldValue; yours: FieldValue; bothChanged: boolean; uncertain: boolean; seen: string }
export interface ForkPaperChange { forkPaperId: string; canon: string; title: string; fields: ForkFieldChange[]; tags: { added: string[]; removed: string[] } }
export interface ForkNewPaper { canon: string; title: string; year: number | null; authors: string[]; tags: string[]; relations: number }
export interface ForkRemovedPaper { forkPaperId: string; title: string }
/** yoursChanged: the fork added or retyped this link itself. */
export interface ForkRelationChange { fromCanon: string; toCanon: string; fromTitle: string; toTitle: string; type: string; previousType?: string; op: 'add' | 'remove' | 'retype'; yoursChanged: boolean }
export interface ForkSyncReview { changed: ForkPaperChange[]; added: ForkNewPaper[]; removed: ForkRemovedPaper[]; relations: ForkRelationChange[]; total: number }

export interface ForkSyncDecisions {
  fields: { vault_publication_id: string; field: string; accept: boolean; seen: string }[];
  tags: { vault_publication_id: string; path: string; op: 'add' | 'remove'; accept: boolean }[];
  papers_added: { canon: string; accept: boolean }[];
  papers_removed: { vault_publication_id: string; accept: boolean }[];
  relations: { from_canon: string; to_canon: string; type: string; op: 'add' | 'remove' | 'retype'; accept: boolean }[];
}
export interface ForkSyncResult { applied: Record<'fields' | 'tags' | 'papers_added' | 'papers_removed' | 'relations', number>; rejected: number; stale: number }

const PATH_SEPARATOR = ' › ';
const CHUNK = 500;

/** A value as Postgres prints it as jsonb text (`["a", "b"]`, escapes as escape_json does). */
export function jsonbText(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'string') {
    // eslint-disable-next-line no-control-regex -- control characters are what escape_json escapes
    return `"${value.replace(/[\\"\u0000-\u001f]/g, (c) => {
      switch (c) {
        case '"': return '\\"';
        case '\\': return '\\\\';
        case '\b': return '\\b';
        case '\f': return '\\f';
        case '\n': return '\\n';
        case '\r': return '\\r';
        case '\t': return '\\t';
        default: return `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`;
      }
    })}"`;
  }
  if (Array.isArray(value)) return `[${value.map(jsonbText).join(', ')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${jsonbText(k)}: ${jsonbText(v)}`).join(', ')}}`;
}

/** The token for a value the user saw: md5 of its jsonb text, as apply_fork_sync() computes it. */
export function forkSyncToken(value: unknown): string {
  return md5(jsonbText(value));
}

const same = (a: unknown, b: unknown) => jsonbText(a ?? null) === jsonbText(b ?? null);
const asValue = (value: unknown): FieldValue => (value === undefined ? null : (value as FieldValue));
const lower = (s: string) => s.toLowerCase();

/** The oldest row per canon; rows without a canon can't be matched. */
function byCanon(rows: ForkRow[]): Map<string, ForkRow> {
  const sorted = [...rows].sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1));
  const map = new Map<string, ForkRow>();
  for (const r of sorted) if (r.original_publication_id && !map.has(r.original_publication_id)) map.set(r.original_publication_id, r);
  return map;
}

/** Each paper's tags as paths of names from the root ("area › maps"). */
function tagPathsByPaper(tags: ForkTag[], assignments: ForkAssignment[]): Map<string, string[]> {
  const tagById = new Map(tags.map((t) => [t.id, t]));
  const pathOf = (id: string): string | null => {
    const names: string[] = [];
    let current = tagById.get(id);
    const seen = new Set<string>();
    while (current) {
      if (seen.has(current.id)) return null;
      seen.add(current.id);
      names.unshift(current.name);
      if (!current.parent_id) return names.join(PATH_SEPARATOR);
      current = tagById.get(current.parent_id);
    }
    return null; // a parent outside these tags: not a path in this vault
  };
  const byPaper = new Map<string, string[]>();
  for (const a of assignments) {
    if (!a.vault_publication_id) continue;
    const path = pathOf(a.tag_id);
    if (!path) continue;
    const list = byPaper.get(a.vault_publication_id) ?? [];
    if (!list.some((p) => lower(p) === lower(path))) list.push(path);
    byPaper.set(a.vault_publication_id, list);
  }
  for (const list of byPaper.values()) list.sort();
  return byPaper;
}

const hasPath = (list: string[], path: string) => list.some((p) => lower(p) === lower(path));
const pairKey = (from: string, to: string) => `${from}|${to}`;

/** What the original changed since the fork's baseline. Pure. */
export function computeForkSyncReview(s: ForkSyncSnapshot): ForkSyncReview {
  const original = byCanon(s.originalRows);
  const fork = byCanon(s.forkRows);
  const baselineOf = new Map(s.baselines.map((b) => [b.vault_publication_id, b]));
  const originalPaths = tagPathsByPaper(s.originalTags, s.originalAssignments);
  const forkPaths = tagPathsByPaper(s.forkTags, s.forkAssignments);
  const known = new Set(s.syncBaseline.known_papers ?? []);
  const declined = new Set(s.syncBaseline.declined_papers ?? []);

  const changed: ForkPaperChange[] = [];
  const removed: ForkRemovedPaper[] = [];
  for (const row of s.forkRows) {
    const baseline = baselineOf.get(row.id);
    if (!baseline) continue; // the fork's own paper
    const canon = row.original_publication_id;
    const theirs = canon ? original.get(canon) : undefined;
    if (!canon || !theirs) { removed.push({ forkPaperId: row.id, title: String(row.title ?? '') }); continue; }
    if (fork.get(canon)?.id !== row.id) continue; // a duplicate copy: only the oldest is followed
    const fields: ForkFieldChange[] = [];
    for (const field of BIBLIOGRAPHIC_FIELDS) {
      const base = asValue(baseline.fields[field]);
      const now = asValue(theirs[field]);
      const yours = asValue(row[field]);
      if (same(now, base) || same(yours, now)) continue;
      fields.push({ field, baseline: base, original: now, yours, bothChanged: !same(yours, base), uncertain: Boolean(s.syncBaseline.backfilled), seen: forkSyncToken(now) });
    }
    const basePaths = Array.isArray(baseline.tags) ? (baseline.tags as string[]) : [];
    const theirPaths = originalPaths.get(theirs.id) ?? [];
    const yourPaths = forkPaths.get(row.id) ?? [];
    const added = theirPaths.filter((p) => !hasPath(basePaths, p) && !hasPath(yourPaths, p));
    const gone = basePaths.filter((p) => !hasPath(theirPaths, p) && hasPath(yourPaths, p));
    if (fields.length || added.length || gone.length) {
      changed.push({ forkPaperId: row.id, canon, title: String(row.title ?? ''), fields, tags: { added, removed: gone } });
    }
  }

  const addedPapers: ForkNewPaper[] = [];
  const newCanons = new Set<string>();
  for (const [canon, row] of original) {
    if (fork.has(canon) || known.has(canon) || declined.has(canon)) continue;
    newCanons.add(canon);
    addedPapers.push({
      canon,
      title: String(row.title ?? ''),
      year: typeof row.year === 'number' ? row.year : null,
      authors: Array.isArray(row.authors) ? (row.authors as string[]) : [],
      tags: originalPaths.get(row.id) ?? [],
      relations: 0,
    });
  }

  const canonOfOriginal = new Map(s.originalRows.map((r) => [r.id, r.original_publication_id]));
  const canonOfFork = new Map(s.forkRows.map((r) => [r.id, r.original_publication_id]));
  const reachable = (canon: string | null | undefined) => Boolean(canon && (fork.has(canon) || newCanons.has(canon)));
  for (const paper of addedPapers) {
    paper.relations = s.originalRelations.filter((r) => {
      const from = canonOfOriginal.get(r.publication_id);
      const to = canonOfOriginal.get(r.related_publication_id);
      return (from === paper.canon && reachable(to)) || (to === paper.canon && reachable(from));
    }).length;
  }

  // Links between two papers both in the fork.
  const theirLinks = new Map<string, string>();
  for (const r of s.originalRelations) {
    const from = canonOfOriginal.get(r.publication_id);
    const to = canonOfOriginal.get(r.related_publication_id);
    if (from && to && fork.has(from) && fork.has(to)) theirLinks.set(pairKey(from, to), r.relation_type);
  }
  const yourLinks = new Map<string, string>();
  for (const r of s.forkRelations) {
    const from = canonOfFork.get(r.publication_id);
    const to = canonOfFork.get(r.related_publication_id);
    if (from && to) yourLinks.set(pairKey(from, to), r.relation_type);
  }
  const baseLinks = new Map<string, string>();
  for (const [from, type, to] of s.syncBaseline.relations ?? []) {
    if (fork.has(from) && fork.has(to)) baseLinks.set(pairKey(from, to), type);
  }
  const titleOf = (canon: string) => String(fork.get(canon)?.title ?? '');
  const relations: ForkRelationChange[] = [];
  for (const [key, type] of theirLinks) {
    const [from, to] = key.split('|');
    const base = baseLinks.get(key);
    const yours = yourLinks.get(key);
    if (base === type || yours === type) continue;
    // the fork's own choice: a link it added, retyped, or removed since the baseline
    const yoursChanged = base !== undefined ? yours !== base : yours !== undefined;
    const change = { fromCanon: from, toCanon: to, fromTitle: titleOf(from), toTitle: titleOf(to), type, yoursChanged };
    if (yours !== undefined) relations.push({ ...change, previousType: yours, op: 'retype' });
    else if (base !== undefined) relations.push({ ...change, previousType: base, op: 'add' });
    else relations.push({ ...change, op: 'add' });
  }
  for (const [key, type] of baseLinks) {
    if (theirLinks.has(key) || !yourLinks.has(key)) continue;
    const [from, to] = key.split('|');
    relations.push({ fromCanon: from, toCanon: to, fromTitle: titleOf(from), toTitle: titleOf(to), type: yourLinks.get(key) ?? type, op: 'remove', yoursChanged: yourLinks.get(key) !== type });
  }

  const total = changed.reduce((n, c) => n + c.fields.length + c.tags.added.length + c.tags.removed.length, 0)
    + addedPapers.length + removed.length + relations.length;
  return { changed, added: addedPapers, removed, relations, total };
}

type Result<T> = { data: T[]; error: unknown };
const failed = (error: unknown) => new Error((error as { message?: string } | null)?.message ?? 'could not read the vaults');
const ROW_COLUMNS = ['id', 'original_publication_id', 'created_at', ...BIBLIOGRAPHIC_FIELDS].join(', ');

/** Everything the review needs, read as the signed-in editor (paged, in parallel). */
export async function loadForkSyncSnapshot(forkVaultId: string, originalVaultId: string): Promise<ForkSyncSnapshot> {
  type Page = PromiseLike<{ data: ForkRow[] | null; error: unknown }>;
  const rows = (table: 'vault_publications' | 'readable_vault_publications', vaultId: string) => fetchAllRows<ForkRow>((from, to) => (table === 'vault_publications'
    ? supabase.from('vault_publications').select(ROW_COLUMNS).eq('vault_id', vaultId).order('id').range(from, to)
    : supabase.from('readable_vault_publications').select(ROW_COLUMNS).eq('vault_id', vaultId).order('id').range(from, to)) as unknown as Page);
  const tags = (vaultId: string) => fetchAllRows<ForkTag>((from, to) =>
    supabase.from('tags').select('id, name, parent_id, color, created_at').eq('vault_id', vaultId).order('id').range(from, to));
  const [forkRows, originalRows, forkTags, originalTags, state] = await Promise.all([
    rows('vault_publications', forkVaultId),
    rows('readable_vault_publications', originalVaultId),
    tags(forkVaultId),
    tags(originalVaultId),
    supabase.from('fork_sync_state').select('state').eq('forked_vault_id', forkVaultId).maybeSingle(),
  ]);
  for (const r of [forkRows, originalRows, forkTags, originalTags] as Result<unknown>[]) if (r.error) throw failed(r.error);
  if (state.error) throw failed(state.error);
  const forkIds = forkRows.data.map((r) => r.id);
  const originalIds = originalRows.data.map((r) => r.id);
  const assignments = (ids: string[]) => fetchAllRowsForIds<ForkAssignment>(ids, (chunk, from, to) =>
    supabase.from('publication_tags').select('vault_publication_id, tag_id').in('vault_publication_id', chunk).order('id').range(from, to));
  const relationsOf = (ids: string[]) => fetchAllRowsForIds<ForkRelation>(ids, (chunk, from, to) =>
    supabase.from('publication_relations').select('publication_id, related_publication_id, relation_type').in('publication_id', chunk).order('id').range(from, to));
  const [baselines, forkAssignments, originalAssignments, forkRelations, originalRelations] = await Promise.all([
    fetchAllRowsForIds<ForkBaseline>(forkIds, (chunk, from, to) =>
      supabase.from('fork_paper_baselines').select('vault_publication_id, fields, tags').in('vault_publication_id', chunk).order('vault_publication_id').range(from, to) as unknown as PromiseLike<{ data: ForkBaseline[] | null; error: unknown }>),
    assignments(forkIds),
    assignments(originalIds),
    relationsOf(forkIds),
    relationsOf(originalIds),
  ]);
  for (const r of [baselines, forkAssignments, originalAssignments, forkRelations, originalRelations] as Result<unknown>[]) if (r.error) throw failed(r.error);
  return {
    forkRows: forkRows.data,
    originalRows: originalRows.data,
    baselines: baselines.data,
    forkTags: forkTags.data,
    originalTags: originalTags.data,
    forkAssignments: forkAssignments.data,
    originalAssignments: originalAssignments.data,
    forkRelations: forkRelations.data,
    originalRelations: originalRelations.data,
    syncBaseline: ((state.data as { state?: ForkSyncState } | null)?.state ?? {}) as ForkSyncState,
  };
}

const KINDS = ['fields', 'tags', 'papers_added', 'papers_removed', 'relations'] as const;

/**
 * Applies the decisions, up to 500 per call (each its own transaction): a first sync of a big
 * fork can carry thousands. Only the last call is final (updates what's known and declined).
 */
export async function applyForkSync(forkVaultId: string, decisions: ForkSyncDecisions): Promise<ForkSyncResult> {
  const items = KINDS.flatMap((kind) => (decisions[kind] as unknown[]).map((item) => ({ kind, item })));
  const chunks: typeof items[] = [];
  for (let i = 0; i < items.length; i += CHUNK) chunks.push(items.slice(i, i + CHUNK));
  if (!chunks.length) chunks.push([]);
  const total: ForkSyncResult = { applied: { fields: 0, tags: 0, papers_added: 0, papers_removed: 0, relations: 0 }, rejected: 0, stale: 0 };
  for (let i = 0; i < chunks.length; i += 1) {
    const part = Object.fromEntries(KINDS.map((kind) => [kind, chunks[i].filter((c) => c.kind === kind).map((c) => c.item)]));
    const { data, error } = await supabase.rpc('apply_fork_sync', { p_fork_vault_id: forkVaultId, p_decisions: part as unknown as Json, p_final: i === chunks.length - 1 });
    if (error) throw new Error(error.message);
    const result = data as unknown as ForkSyncResult;
    for (const kind of KINDS) total.applied[kind] += result.applied?.[kind] ?? 0;
    total.rejected += result.rejected ?? 0;
    total.stale += result.stale ?? 0;
  }
  return total;
}
