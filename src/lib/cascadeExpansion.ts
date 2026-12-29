// Cascading citation expansion in the browser: the API call for one source of one round, merging
// the three sources' answers, the TF-IDF match against the vault, ranking, and the default seeds.
// The API (POST /vaults/:vaultId/expand) does the outside lookups; the cap comes from its meta.
import { supabase } from '@/integrations/supabase/client';
import { getBackendApiBaseUrl } from '@/lib/apiKeys';
import { normalizeBiblioString } from '@/lib/dupeDetection';
import { paperTopicalWords } from '@/lib/tagSuggestions';
import { tfidfSimilarities } from '@/lib/tfidf';

export type ExpandSource = 'references' | 'citing' | 'similar';
export interface CandidateLink { seed_id: string; how: 'cites' | 'cited_by' | 'similar' }
export interface Candidate {
  paper: {
    title: string | null; authors: string[]; year: number | null; venue: string | null; doi: string | null;
    abstract: string | null; ids: { openalex?: string; s2?: string }; citation_count: number | null;
  };
  links: CandidateLink[];
  in_vault: string | null;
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

/** Papers one similarity call scores (the API's limit, with up to 50 seeds in the same batch). */
export const MAX_SIMILARITY_PAPERS = 450;

/** The cards a round's similarity call scores, best ranked first: by DOI, else Semantic Scholar id. */
export function similarityPapers(ranked: RoundCandidate[], max = MAX_SIMILARITY_PAPERS): { keys: string[]; papers: ({ doi: string } | { s2: string })[] } {
  const keys: string[] = [];
  const papers: ({ doi: string } | { s2: string })[] = [];
  for (const c of ranked) {
    if (papers.length >= max) break;
    const doi = bareDoi(c.paper.doi);
    if (doi) { keys.push(c.key); papers.push({ doi }); } else if (c.paper.ids.s2) { keys.push(c.key); papers.push({ s2: c.paper.ids.s2 }); }
  }
  return { keys, papers };
}

/** Waits before each retry of a refused similarity call: one Semantic Scholar key serves everyone. */
export const SIMILARITY_RETRY_WAITS_MS = [5000, 10000, 20000];

/**
 * A round's similarity, its last call and its only Semantic Scholar one: a score per card key (null
 * without an embedding). A refusal (429) waits and tries again, 5, 10 and 20 s, telling `onWait`,
 * before it's the answer.
 */
export async function requestSimilarity(
  vaultId: string,
  seeds: string[] | undefined,
  { keys, papers }: { keys: string[]; papers: ({ doi: string } | { s2: string })[] },
  { signal, onWait, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }: { signal?: AbortSignal; onWait?: (ms: number) => void; sleep?: (ms: number) => Promise<void> } = {},
): Promise<Map<string, number | null>> {
  const body = { source: 'similarity', ...(seeds ? { seeds } : {}), papers };
  for (let attempt = 0; ; attempt++) {
    try {
      const answer = await postExpand<{ similarity: number | null }[]>(vaultId, body, signal);
      return new Map(keys.map((key, i) => [key, answer.data[i]?.similarity ?? null]));
    } catch (error) {
      const wait = SIMILARITY_RETRY_WAITS_MS[attempt];
      if (!(error instanceof ExpandError) || error.status !== 429 || wait === undefined || signal?.aborted) throw error;
      onWait?.(wait);
      await sleep(wait);
    }
  }
}

const bareDoi = (doi: string | null | undefined) =>
  String(doi ?? '').trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').toLowerCase() || null;

/** One key per paper: its DOI however written, else a provider id, else its title. */
export function candidateKey(c: Candidate): string {
  return bareDoi(c.paper.doi)
    ?? (c.paper.ids.openalex ? `oa:${c.paper.ids.openalex}` : c.paper.ids.s2 ? `s2:${c.paper.ids.s2}` : `t:${normalizeBiblioString(c.paper.title ?? '')}`);
}

/** The sources' answers as one list: a paper found twice keeps every link and its in-vault flag. */
export function mergeCandidates(lists: Candidate[][]): Candidate[] {
  const byKey = new Map<string, Candidate>();
  for (const c of lists.flat()) {
    const key = candidateKey(c);
    const seen = byKey.get(key);
    if (!seen) { byKey.set(key, { ...c, links: [...c.links], paper: { ...c.paper, ids: { ...c.paper.ids } } }); continue; }
    for (const l of c.links) if (!seen.links.some((x) => x.seed_id === l.seed_id && x.how === l.how)) seen.links.push(l);
    seen.in_vault = seen.in_vault ?? c.in_vault;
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
 * Ranked: new papers first, then 0.8 word match + 0.2 links (log, ten or more is full); citations break
 * ties. Similarity arrives later in its own call and doesn't re-rank (the cards stay where they are).
 */
export function rankCandidates(cs: Candidate[], corpus: CorpusPaper[], round: 1 | 2): RoundCandidate[] {
  return cs.map((c) => {
    const match = matchScore(c, corpus);
    const links = Math.min(1, Math.log2(1 + c.links.length) / Math.log2(11));
    return { ...c, key: candidateKey(c), round, match, rank: 0.8 * match + 0.2 * links };
  // Papers already in the vault after the new ones: they can't be added, so they don't take the top.
  }).sort((a, b) => Number(Boolean(a.in_vault)) - Number(Boolean(b.in_vault)) || b.rank - a.rank || (b.paper.citation_count ?? 0) - (a.paper.citation_count ?? 0));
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
