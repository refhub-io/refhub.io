// Cascading citation expansion in the browser: the API call for one source of one round, merging
// the three sources' answers, the TF-IDF match against the vault, ranking, and the default seeds.
// The API (POST /vaults/:vaultId/expand) does the outside lookups; the cap comes from its meta.
import { supabase } from '@/integrations/supabase/client';
import { getBackendApiBaseUrl } from '@/lib/apiKeys';
import { normalizeBiblioString } from '@/lib/dupeDetection';
import { paperTopicalWords } from '@/lib/tagSuggestions';
import { tfidfSimilarities } from '@/lib/tfidf';
import { getValidHttpUrl } from '@/lib/safeUrl';

export type ExpandSource = 'references' | 'citing' | 'similar';
export interface CandidateLink { seed_id: string; how: 'cites' | 'cited_by' | 'similar' }
export interface Candidate {
  paper: {
    title: string | null; authors: string[]; year: number | null; venue: string | null; doi: string | null;
    abstract: string | null; ids: { openalex?: string; s2?: string }; citation_count: number | null;
  };
  links: CandidateLink[];
  in_vault: string | null;
  /** A vault paper whose title this one mostly holds: probably the same paper (still addable). */
  near_copy_of: string | null;
  /** 0–1 from OpenAlex: topic overlap and shared references with the seeds; null when neither is known. */
  relatedness: number | null;
}
export interface ExpandMeta {
  source: ExpandSource; seeds_used: number; seeds_unresolved: string[]; provider: string; truncated: boolean; max_seeds: number;
}
export type RoundCandidate = Candidate & { key: string; round: 1 | 2; match: number; rank: number };

/** The seed cap before the API has said (meta.max_seeds); the API is the source of the number. */
export const DEFAULT_MAX_SEEDS = 50;
/** Vault papers a candidate's TF-IDF match is computed against. */
export const MATCH_CORPUS_SIZE = 200;

export class ExpandError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) { super(message); }
}

/** One POST to the expand route with the session bearer; the API's error comes back as an ExpandError. */
async function postExpand<T>(vaultId: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<{ data: T; meta: ExpandMeta }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ExpandError('Sign in to expand a vault.', 'not_signed_in', 401);
  const response = await fetch(`${getBackendApiBaseUrl()}/vaults/${encodeURIComponent(vaultId)}/expand`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  const payload = await response.json().catch(() => null) as { data?: T; meta?: ExpandMeta; error?: { code?: string; message?: string } } | null;
  if (!response.ok || !payload?.data) {
    throw new ExpandError(payload?.error?.message ?? 'refhub could not expand this vault.', payload?.error?.code ?? 'expand_failed', response.status);
  }
  return { data: payload.data, meta: payload.meta as ExpandMeta };
}

/** One source of one round (the API's POST /vaults/:id/expand), with the signed-in session. */
export async function requestExpand(
  vaultId: string,
  body: { source: ExpandSource; seeds?: string[]; topic?: string },
  signal?: AbortSignal,
): Promise<{ candidates: Candidate[]; meta: ExpandMeta }> {
  const { data, meta } = await postExpand<Candidate[]>(vaultId, body, signal);
  return { candidates: data, meta };
}

const bareDoi = (doi: string | null | undefined) =>
  String(doi ?? '').trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').toLowerCase() || null;

/** Where to read a found paper before adding it: its DOI, else its OpenAlex or Semantic Scholar page. */
export function candidatePaperUrl(paper: Candidate['paper']): string | null {
  const doi = bareDoi(paper.doi);
  const openalex = paper.ids.openalex?.trim();
  const s2 = paper.ids.s2?.trim();
  const url = doi ? `https://doi.org/${doi}`
    : openalex ? (/^https?:/i.test(openalex) ? openalex : `https://openalex.org/${openalex}`)
    : s2 ? `https://www.semanticscholar.org/paper/${s2}` : null;
  return getValidHttpUrl(url);
}

/** One key per paper: its DOI however written, else a provider id, else its title. */
export function candidateKey(c: Candidate): string {
  return bareDoi(c.paper.doi)
    ?? (c.paper.ids.openalex ? `oa:${c.paper.ids.openalex}` : c.paper.ids.s2 ? `s2:${c.paper.ids.s2}` : `t:${normalizeBiblioString(c.paper.title ?? '')}`);
}

/** The sources' answers as one list: a paper found twice keeps every link, its in-vault flag and its best relatedness. */
export function mergeCandidates(lists: Candidate[][]): Candidate[] {
  const byKey = new Map<string, Candidate>();
  for (const c of lists.flat()) {
    const key = candidateKey(c);
    const seen = byKey.get(key);
    if (!seen) { byKey.set(key, { ...c, links: [...c.links], paper: { ...c.paper, ids: { ...c.paper.ids } } }); continue; }
    for (const l of c.links) if (!seen.links.some((x) => x.seed_id === l.seed_id && x.how === l.how)) seen.links.push(l);
    seen.in_vault = seen.in_vault ?? c.in_vault;
    seen.near_copy_of = seen.near_copy_of ?? c.near_copy_of;
    // only openalex scores relatedness: a paper semantic scholar answered first keeps openalex's score
    if (c.relatedness != null && (seen.relatedness == null || c.relatedness > seen.relatedness)) seen.relatedness = c.relatedness;
    seen.paper.ids = { ...c.paper.ids, ...seen.paper.ids };
  }
  return [...byKey.values()];
}

type CorpusPaper = { title?: string | null; abstract?: string | null };

/** The vault papers a match is computed against: the seeds first, then the others, at most 200. */
export function matchCorpus<T extends CorpusPaper & { id: string }>(vaultPapers: T[], seedIds: string[]): T[] {
  const seeds = new Set(seedIds);
  return [...vaultPapers.filter((p) => seeds.has(p.id)), ...vaultPapers.filter((p) => !seeds.has(p.id))].slice(0, MATCH_CORPUS_SIZE);
}

/** How well a candidate matches the vault: the mean of its three best TF-IDF similarities, 0 to 1. */
export function matchScore(c: Candidate, corpus: CorpusPaper[]): number {
  if (!corpus.length) return 0;
  const scores = tfidfSimilarities(paperTopicalWords({ title: c.paper.title ?? '', abstract: c.paper.abstract ?? undefined }), corpus.map((p) => paperTopicalWords({ title: p.title ?? '', abstract: p.abstract ?? undefined })));
  const best = scores.sort((a, b) => b - a).slice(0, 3);
  return best.reduce((sum, s) => sum + s, 0) / best.length;
}

/**
 * Ranked: new papers first, near copies of yours next, papers already in the vault last (they can't
 * be added); within each, the most related first (the API's relatedness; unscored after), then the
 * word match and links (0.8 match + 0.2 links, log, ten or more is full), then citations.
 */
export function rankCandidates(cs: Candidate[], corpus: CorpusPaper[], round: 1 | 2): RoundCandidate[] {
  const group = (c: Candidate) => (c.in_vault ? 2 : c.near_copy_of ? 1 : 0);
  return cs.map((c) => {
    const match = matchScore(c, corpus);
    const links = Math.min(1, Math.log2(1 + c.links.length) / Math.log2(11));
    return { ...c, key: candidateKey(c), round, match, rank: 0.8 * match + 0.2 * links };
  }).sort((a, b) => group(a) - group(b)
    || (b.relatedness ?? -1) - (a.relatedness ?? -1)
    || b.rank - a.rank
    || (b.paper.citation_count ?? 0) - (a.paper.citation_count ?? 0));
}

/** The seeds a round starts with: the selection alone, else the best connected, then the newest; at most `max`. */
export function defaultSeeds(
  papers: { id: string; year?: number | null; created_at?: string | null }[],
  relations: { publication_id: string; related_publication_id: string }[],
  selectedIds: string[],
  max: number,
): string[] {
  const degree = new Map<string, number>();
  for (const r of relations) for (const id of [r.publication_id, r.related_publication_id]) degree.set(id, (degree.get(id) ?? 0) + 1);
  const picked = selectedIds.filter((id) => papers.some((p) => p.id === id));
  if (picked.length) return picked.slice(0, max); // picking papers means those papers
  const rest = papers.filter((p) => !picked.includes(p.id)).sort((a, b) =>
    (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
  return [...picked, ...rest.map((p) => p.id)].slice(0, max);
}
