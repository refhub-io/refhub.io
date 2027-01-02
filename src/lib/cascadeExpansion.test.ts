import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'tok' } }, error: null }) } },
}));
vi.mock('@/lib/apiKeys', () => ({ getBackendApiBaseUrl: () => 'https://api.test/api/v1' }));

import {
  candidateKey, candidatePaperUrl, defaultSeeds, matchCorpus, mergeCandidates, rankCandidates, requestExpand,
  type Candidate,
} from './cascadeExpansion';

const cand = (over: Partial<Candidate> & { title?: string; doi?: string | null; cites?: number } = {}): Candidate => ({
  paper: { title: over.title ?? 'Graph drawing aesthetics', authors: ['Ada'], year: 2020, venue: 'J', doi: over.doi === undefined ? '10.1/a' : over.doi, abstract: null, ids: {}, citation_count: over.cites ?? 0 },
  links: over.links ?? [],
  in_vault: over.in_vault ?? null,
  near_copy_of: over.near_copy_of ?? null,
  relatedness: over.relatedness === undefined ? null : over.relatedness,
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

  it('candidatePaperUrl: where to read a paper before adding it (doi, else openalex, else semantic scholar)', () => {
    const withIds = (doi: string | null, ids: Candidate['paper']['ids']) => ({ ...cand({ doi }).paper, ids });
    expect(candidatePaperUrl(withIds('https://doi.org/10.1/AbC', {}))).toBe('https://doi.org/10.1/abc');
    expect(candidatePaperUrl(withIds(null, { openalex: 'W123', s2: 'abc' }))).toBe('https://openalex.org/W123');
    expect(candidatePaperUrl(withIds(null, { s2: 'f00d' }))).toBe('https://www.semanticscholar.org/paper/f00d');
    expect(candidatePaperUrl(withIds(null, {}))).toBeNull();
    // ids are another service's data: nothing in them becomes a script link
    expect(candidatePaperUrl(withIds(null, { openalex: 'https://openalex.org/W9' }))).toBe('https://openalex.org/W9');
    expect(candidatePaperUrl(withIds('javascript:alert(1)', {}))).toBe('https://doi.org/javascript:alert(1)');
  });

  it('mergeCandidates keeps the relatedness a second source knows (semantic scholar has none), so best match follows it', () => {
    const fromS2 = cand({ relatedness: null });
    const fromOpenAlex = cand({ relatedness: 0.8, near_copy_of: 'v9' });
    const [m] = mergeCandidates([[fromS2], [fromOpenAlex]]);
    expect(m.relatedness).toBe(0.8);
    expect(m.near_copy_of).toBe('v9');
    // the higher of two scores
    expect(mergeCandidates([[cand({ relatedness: 0.9 })], [cand({ relatedness: 0.4 })]])[0].relatedness).toBe(0.9);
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






  it('rankCandidates: the most related first, unscored after, the word match breaking ties; in the vault and near copies last', () => {
    const corpus = [{ title: 'Graph drawing aesthetics', abstract: null }];
    const ranked = rankCandidates([
      cand({ doi: '10.1/low', relatedness: 0.2, title: 'Protein folding' }),
      cand({ doi: '10.1/high', relatedness: 0.9 }),
      cand({ doi: '10.1/none', relatedness: null, title: 'Graph drawing aesthetics' }),
      cand({ doi: '10.1/copy', relatedness: 0.99, near_copy_of: 'v1' }),
      cand({ doi: '10.1/owned', relatedness: 0.99, in_vault: 'v2' }),
      cand({ doi: '10.1/tie-words', relatedness: 0.2, title: 'Graph drawing aesthetics' }),
    ], corpus, 1);
    expect(ranked.map((r) => r.paper.doi)).toEqual(['10.1/high', '10.1/tie-words', '10.1/low', '10.1/none', '10.1/copy', '10.1/owned']);
  });
});
