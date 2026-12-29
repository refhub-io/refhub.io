import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'tok' } }, error: null }) } },
}));
vi.mock('@/lib/apiKeys', () => ({ getBackendApiBaseUrl: () => 'https://api.test/api/v1' }));

import {
  candidateKey, defaultSeeds, matchCorpus, mergeCandidates, rankCandidates, requestExpand, requestSimilarity, similarityPapers,
  MAX_SIMILARITY_PAPERS, type Candidate,
} from './cascadeExpansion';

const cand = (over: Partial<Candidate> & { title?: string; doi?: string | null; cites?: number } = {}): Candidate => ({
  paper: { title: over.title ?? 'Graph drawing aesthetics', authors: ['Ada'], year: 2020, venue: 'J', doi: over.doi === undefined ? '10.1/a' : over.doi, abstract: null, ids: {}, citation_count: over.cites ?? 0 },
  links: over.links ?? [],
  in_vault: over.in_vault ?? null,
});

afterEach(() => vi.unstubAllGlobals());

describe('cascadeExpansion', () => {
  it('candidateKey: the DOI however written, else ids, else the title', () => {
    expect(candidateKey(cand({ doi: 'https://doi.org/10.1/AbC' }))).toBe('10.1/abc');
    expect(candidateKey({ ...cand({ doi: null }), paper: { ...cand({ doi: null }).paper, ids: { openalex: 'W9' } } })).toBe('oa:W9');
    expect(candidateKey(cand({ doi: null, title: 'Graph Drawing!' }))).toBe('t:graph drawing');
  });

  it('mergeCandidates unions the links of a paper found by two sources, and keeps in_vault', () => {
    const a = cand({ links: [{ seed_id: 's1', how: 'cited_by' }] });
    const b = cand({ doi: 'https://doi.org/10.1/A', links: [{ seed_id: 's1', how: 'cited_by' }, { seed_id: 's2', how: 'similar' }], in_vault: 'v1' });
    const [m, ...rest] = mergeCandidates([[a], [b]]);
    expect(rest).toEqual([]);
    expect(m.links).toEqual([{ seed_id: 's1', how: 'cited_by' }, { seed_id: 's2', how: 'similar' }]);
    expect(m.in_vault).toBe('v1');
  });

  it('rankCandidates puts a close word match with links first; citations break ties', () => {
    const corpus = [{ title: 'Graph drawing aesthetics and readability', abstract: 'edge crossings in node link diagrams' }];
    const close = cand({ title: 'Readability of graph drawing aesthetics', doi: '10.1/c', links: [{ seed_id: 's1', how: 'cites' }] });
    const far = cand({ title: 'Protein folding with deep networks', doi: '10.1/f' });
    const tieA = cand({ title: 'Unrelated words here', doi: '10.1/t1', cites: 5 });
    const tieB = cand({ title: 'Unrelated words here', doi: '10.1/t2', cites: 50 });
    const ranked = rankCandidates([far, tieA, close, tieB], corpus, 1);
    expect(ranked[0].paper.doi).toBe('10.1/c');
    expect(ranked[0].match).toBeGreaterThan(0);
    expect(ranked.map((r) => r.paper.doi).indexOf('10.1/t2')).toBeLessThan(ranked.map((r) => r.paper.doi).indexOf('10.1/t1'));
    expect(ranked.every((r) => r.round === 1 && typeof r.rank === 'number')).toBe(true);
  });

  // Live: papers already in the vault link to many seeds, so they filled the top; they can't be added.
  it('rankCandidates puts papers already in the vault after the new ones', () => {
    const corpus = [{ title: 'Graph drawing aesthetics', abstract: null }];
    const owned = cand({ title: 'Graph drawing aesthetics', doi: '10.1/o', in_vault: 'v1', links: Array.from({ length: 9 }, (_, i) => ({ seed_id: `s${i}`, how: 'cited_by' as const })) });
    const fresh = cand({ title: 'Protein folding', doi: '10.1/n' });
    expect(rankCandidates([owned, fresh], corpus, 1).map((r) => r.paper.doi)).toEqual(['10.1/n', '10.1/o']);
  });

  // Picking papers means those papers: "expand from selected" with 1 ticked used the whole vault.
  it('defaultSeeds: a selection is the seeds, alone (at most max)', () => {
    const papers = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(defaultSeeds(papers, [], ['b'], 50)).toEqual(['b']);
    expect(defaultSeeds(papers, [], ['b', 'gone', 'c'], 1)).toEqual(['b']);
  });

  it('defaultSeeds without a selection: the best connected, then the newest, at most max', () => {
    const papers = [
      { id: 'old', year: 2001, created_at: '2020-01-01' }, { id: 'hub', year: 2010, created_at: '2020-01-02' },
      { id: 'new', year: 2024, created_at: '2024-01-01' }, { id: 'picked', year: 2000, created_at: '2019-01-01' },
    ];
    const relations = [{ publication_id: 'hub', related_publication_id: 'old' }, { publication_id: 'hub', related_publication_id: 'new' }];
    expect(defaultSeeds(papers, relations, [], 2)).toEqual(['hub', 'new']);
    expect(defaultSeeds(papers, relations, [], 50)).toHaveLength(4);
  });

  it('matchCorpus: the seeds first, then other papers, at most 200', () => {
    const papers = Array.from({ length: 300 }, (_, i) => ({ id: `p${i}`, title: `T${i}`, abstract: null }));
    const corpus = matchCorpus(papers, ['p250', 'p251']);
    expect(corpus).toHaveLength(200);
    expect(corpus.slice(0, 2).map((p) => p.title)).toEqual(['T250', 'T251']);
  });

  it('requestExpand sends the session bearer and surfaces the API error code', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ data: [cand()], meta: { max_seeds: 50, source: 'similar' } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'too_many_seeds', message: 'A round expands from at most 50 papers' } }), { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);
    const ok = await requestExpand('v1', { source: 'similar', seeds: ['a'] });
    expect(ok.meta.max_seeds).toBe(50);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.test/api/v1/vaults/v1/expand');
    expect(init.headers.authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual({ source: 'similar', seeds: ['a'] });
    await expect(requestExpand('v1', { source: 'similar', seeds: ['a'] })).rejects.toMatchObject({ code: 'too_many_seeds', status: 400 });
  });

  // Similarity is the round's last call: the cards' ids, scored against the seeds.
  it('similarityPapers: each card by DOI, else its Semantic Scholar id; others skipped; at most 450', () => {
    expect(MAX_SIMILARITY_PAPERS).toBe(450);
    const s2 = { ...cand({ doi: null }), paper: { ...cand({ doi: null }).paper, ids: { s2: 'abc' } } };
    const oa = { ...cand({ doi: null }), paper: { ...cand({ doi: null }).paper, ids: { openalex: 'W1' } } };
    const ranked = rankCandidates([cand({ doi: '10.1/A' }), s2, oa], [], 1);
    expect(similarityPapers(ranked)).toEqual({ keys: ['10.1/a', 's2:abc'], papers: [{ doi: '10.1/a' }, { s2: 'abc' }] });
    const many = rankCandidates(Array.from({ length: 500 }, (_, i) => cand({ doi: `10.1/${i}` })), [], 1);
    expect(similarityPapers(many).papers).toHaveLength(450);
  });

  it('requestSimilarity posts source similarity and answers a score per key', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ similarity: 0.9 }, { similarity: null }], meta: {} }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const scores = await requestSimilarity('v1', ['s1'], { keys: ['a', 'b'], papers: [{ doi: '10.1/a' }, { s2: 'b' }] });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ source: 'similarity', seeds: ['s1'], papers: [{ doi: '10.1/a' }, { s2: 'b' }] });
    expect(scores).toEqual(new Map([['a', 0.9], ['b', null]]));
  });

  // One Semantic Scholar key for everyone: a refusal waits and tries again (5, 10, 20 s) before
  // it's a failure, and says it's waiting.
  it('requestSimilarity waits 5, 10 and 20 s on a 429, saying so, before it gives up', async () => {
    const limited = () => new Response(JSON.stringify({ error: { code: 'semantic_scholar_rate_limited', message: 'slow down' } }), { status: 429 });
    const ok = () => new Response(JSON.stringify({ data: [{ similarity: 0.5 }], meta: {} }), { status: 200 });
    const fetchMock = vi.fn().mockResolvedValueOnce(limited()).mockResolvedValueOnce(limited()).mockResolvedValueOnce(ok());
    vi.stubGlobal('fetch', fetchMock);
    const sleep = vi.fn(async (_ms: number) => {});
    const onWait = vi.fn((_ms: number) => {});
    expect(await requestSimilarity('v1', ['s1'], { keys: ['a'], papers: [{ doi: 'a' }] }, { sleep, onWait })).toEqual(new Map([['a', 0.5]]));
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([5000, 10000]);
    expect(onWait.mock.calls.map(([ms]) => ms)).toEqual([5000, 10000]);
    fetchMock.mockReset().mockImplementation(async () => limited());
    sleep.mockClear();
    await expect(requestSimilarity('v1', ['s1'], { keys: ['a'], papers: [{ doi: 'a' }] }, { sleep })).rejects.toMatchObject({ status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([5000, 10000, 20000]);
  });

  it('requestSimilarity doesn\'t retry other errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'semantic_scholar_unavailable', message: 'down' } }), { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(requestSimilarity('v1', ['s1'], { keys: ['a'], papers: [{ doi: 'a' }] }, { sleep: async () => {} })).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

});
