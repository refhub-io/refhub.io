import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'tok' } }, error: null }) } },
}));
vi.mock('@/lib/apiKeys', () => ({ getBackendApiBaseUrl: () => 'https://api.test/api/v1' }));

import {
  candidateKey, defaultSeeds, matchCorpus, mergeCandidates, rankCandidates, requestExpand,
  type Candidate,
} from './cascadeExpansion';

const cand = (over: Partial<Candidate> & { title?: string; doi?: string | null; cites?: number } = {}): Candidate => ({
  paper: { title: over.title ?? 'Graph drawing aesthetics', authors: ['Ada'], year: 2020, venue: 'J', doi: over.doi === undefined ? '10.1/a' : over.doi, abstract: null, ids: {}, citation_count: over.cites ?? 0 },
  links: over.links ?? [],
  similarity: over.similarity ?? null,
  in_vault: over.in_vault ?? null,
});

afterEach(() => vi.unstubAllGlobals());

describe('cascadeExpansion', () => {
  it('candidateKey: the DOI however written, else ids, else the title', () => {
    expect(candidateKey(cand({ doi: 'https://doi.org/10.1/AbC' }))).toBe('10.1/abc');
    expect(candidateKey({ ...cand({ doi: null }), paper: { ...cand({ doi: null }).paper, ids: { openalex: 'W9' } } })).toBe('oa:W9');
    expect(candidateKey(cand({ doi: null, title: 'Graph Drawing!' }))).toBe('t:graph drawing');
  });

  it('mergeCandidates unions the links of a paper found by two sources, and keeps in_vault and the best similarity', () => {
    const a = cand({ links: [{ seed_id: 's1', how: 'cited_by' }], similarity: 0.4 });
    const b = cand({ doi: 'https://doi.org/10.1/A', links: [{ seed_id: 's1', how: 'cited_by' }, { seed_id: 's2', how: 'similar' }], similarity: 0.7, in_vault: 'v1' });
    const [m, ...rest] = mergeCandidates([[a], [b]]);
    expect(rest).toEqual([]);
    expect(m.links).toEqual([{ seed_id: 's1', how: 'cited_by' }, { seed_id: 's2', how: 'similar' }]);
    expect(m.similarity).toBe(0.7);
    expect(m.in_vault).toBe('v1');
  });

  it('rankCandidates puts a close match with high similarity and links first; citations break ties', () => {
    const corpus = [{ title: 'Graph drawing aesthetics and readability', abstract: 'edge crossings in node link diagrams' }];
    const close = cand({ title: 'Readability of graph drawing aesthetics', doi: '10.1/c', similarity: 0.9, links: [{ seed_id: 's1', how: 'cites' }] });
    const far = cand({ title: 'Protein folding with deep networks', doi: '10.1/f', similarity: 0.1 });
    const tieA = cand({ title: 'Unrelated words here', doi: '10.1/t1', cites: 5 });
    const tieB = cand({ title: 'Unrelated words here', doi: '10.1/t2', cites: 50 });
    const ranked = rankCandidates([far, tieA, close, tieB], corpus, 1);
    expect(ranked[0].paper.doi).toBe('10.1/c');
    expect(ranked[0].match).toBeGreaterThan(0);
    expect(ranked.map((r) => r.paper.doi).indexOf('10.1/t2')).toBeLessThan(ranked.map((r) => r.paper.doi).indexOf('10.1/t1'));
    expect(ranked.every((r) => r.round === 1 && typeof r.rank === 'number')).toBe(true);
  });

  it('defaultSeeds: the selection first, then the best connected, then the newest, at most max', () => {
    const papers = [
      { id: 'old', year: 2001, created_at: '2020-01-01' }, { id: 'hub', year: 2010, created_at: '2020-01-02' },
      { id: 'new', year: 2024, created_at: '2024-01-01' }, { id: 'picked', year: 2000, created_at: '2019-01-01' },
    ];
    const relations = [{ publication_id: 'hub', related_publication_id: 'old' }, { publication_id: 'hub', related_publication_id: 'new' }];
    expect(defaultSeeds(papers, relations, ['picked'], 3)).toEqual(['picked', 'hub', 'new']);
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
});
