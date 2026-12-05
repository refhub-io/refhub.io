import { describe, expect, it } from 'vitest';

import {
  DUPE_PRESETS,
  findDuplicateCandidates,
  lastNameJaccard,
  normalizeBiblioString,
  normalizeDoi,
  stripDoiPrefix,
  findDuplicate,
  normalizeLastName,
  scorePair,
  similarityRatio,
  tokenSortRatio,
} from './dupeDetection';

describe('normalizeBiblioString', () => {
  it('lowercases, strips punctuation, collapses whitespace', () => {
    expect(normalizeBiblioString('  The  Grammar of Graphics!  ')).toBe('the grammar of graphics');
  });

  it('strips accents', () => {
    expect(normalizeBiblioString('Précis of naïve Bayes')).toBe('precis of naive bayes');
  });

  it('strips LaTeX accent escapes and braces', () => {
    expect(normalizeBiblioString("M{\\\"u}ller and Garc{\\'i}a")).toBe('muller and garcia');
  });

  it('strips LaTeX commands', () => {
    expect(normalizeBiblioString('\\textit{Visual} Analytics')).toBe('visual analytics');
  });

  it('returns empty string for null/undefined', () => {
    expect(normalizeBiblioString(null)).toBe('');
    expect(normalizeBiblioString(undefined)).toBe('');
  });
});

describe('normalizeDoi', () => {
  it('lowercases and strips resolver prefixes', () => {
    expect(normalizeDoi('https://doi.org/10.1109/TVCG.2024.1234')).toBe('10.1109/tvcg.2024.1234');
    expect(normalizeDoi('10.1109/TVCG.2024.1234 ')).toBe('10.1109/tvcg.2024.1234');
  });
});

describe('similarityRatio', () => {
  it('is 1 for identical strings and 0 for disjoint ones', () => {
    expect(similarityRatio('grammar of graphics', 'grammar of graphics')).toBe(1);
    expect(similarityRatio('abc', 'xyz')).toBe(0);
  });

  it('scores near-identical strings high', () => {
    expect(similarityRatio('the grammar of graphics', 'the grammar of graphic')).toBeGreaterThan(0.9);
  });
});

describe('tokenSortRatio', () => {
  it('ignores token order', () => {
    expect(tokenSortRatio('graphics grammar of the', 'the grammar of graphics')).toBe(1);
  });
});

describe('normalizeLastName', () => {
  it('handles "Last, First" bibtex order', () => {
    expect(normalizeLastName('Doe, Jane')).toBe('doe');
  });

  it('handles "First Last" order', () => {
    expect(normalizeLastName('Jane van Doe')).toBe('doe');
  });

  it('gives the same name with or without particles, in either order', () => {
    expect(normalizeLastName('van Beethoven, Ludwig')).toBe('beethoven');
    expect(normalizeLastName('Ludwig van Beethoven')).toBe('beethoven');
    expect(normalizeLastName('van der Waals, Johannes')).toBe('waals');
    expect(normalizeLastName('de la Cruz, María')).toBe('cruz');
  });

  it('drops a Jr/Sr/II suffix, including BibTeX\'s "Last, Jr, First"', () => {
    expect(normalizeLastName('Martin Luther King Jr.')).toBe('king');
    expect(normalizeLastName('King, Jr., Martin Luther')).toBe('king');
    expect(normalizeLastName('Henry Ford II')).toBe('ford');
  });

  it('makes particle and suffix variants count as the same author', () => {
    expect(lastNameJaccard(['van Beethoven, Ludwig'], ['Ludwig van Beethoven'])).toBe(1);
  });
});

describe('accents', () => {
  it('matches precomposed and decomposed accented letters', () => {
    expect(normalizeBiblioString('Mu\u0308ller')).toBe(normalizeBiblioString('M\u00fcller'));
    expect(normalizeBiblioString('Mu\u0308ller')).toBe('muller');
  });
});

describe('pruned scoring finds exactly what scoring every pair finds', () => {
  // A deterministic corpus of near-duplicates and distinct papers, all in one year, so every
  // pair shares a block and the candidate search can be checked against all pairs.
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  const words = ['graph', 'layout', 'visual', 'analytics', 'network', 'dynamic', 'stable', 'treemap', 'edge', 'bundling', 'matrix', 'ordering'];
  const names = ['Doe, Jane', 'Smith, Bob', 'Ng, Ada', 'van Lee, Eve', 'Kim, Ho'];
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const corpus = Array.from({ length: 80 }, (_, i) => {
    const title = Array.from({ length: 3 + Math.floor(rand() * 5) }, () => pick(words)).join(' ');
    return {
      id: `p${i}`,
      title: rand() < 0.3 && i > 0 ? `${title} ${pick(words)}` : title,
      authors: [pick(names), pick(names)],
      year: 2020,
      journal: rand() < 0.5 ? pick(['IEEE VIS', 'CHI', 'EuroVis']) : null,
    };
  });

  it('for the candidate search, in each preset', () => {
    let pairs = 0;
    for (const config of Object.values(DUPE_PRESETS)) {
      const expected = new Set<string>();
      for (let i = 0; i < corpus.length; i++) {
        for (let j = i + 1; j < corpus.length; j++) {
          if (scorePair(corpus[i], corpus[j], config).score >= config.threshold) expected.add(`${corpus[i].id}:${corpus[j].id}`);
        }
      }
      const found = new Set(findDuplicateCandidates(corpus, config).map((c) => `${c.left.id}:${c.right.id}`));
      expect(found).toEqual(expected);
      pairs += expected.size;
    }
    expect(pairs).toBeGreaterThan(0); // the corpus has duplicates to find
  });

  it('for findDuplicate', () => {
    let matches = 0;
    // Near-copies of corpus papers (a typo, a trailing word), and the corpus papers themselves.
    const variants = corpus.slice(0, 20).map((p, i) => ({
      ...p,
      id: `v${i}`,
      title: i % 2 ? p.title.replace(/a/, 'e') : `${p.title}!`,
    }));
    for (const candidate of [...variants, ...corpus.slice(20, 30)]) {
      const pool = corpus.filter((p) => p.id !== candidate.id);
      let best: { id: string; score: number } | null = null;
      for (const pub of pool) {
        const { score } = scorePair({ ...candidate, doi: null }, pub, DUPE_PRESETS.strict);
        if (score >= DUPE_PRESETS.strict.threshold && (!best || score > best.score)) best = { id: pub.id, score };
      }
      expect(findDuplicate(candidate, pool)?.publication.id ?? null).toBe(best?.id ?? null);
      if (best) matches++;
    }
    expect(matches).toBeGreaterThan(0);
  });
});

describe('lastNameJaccard', () => {
  it('is 1 for same author sets regardless of name order/format', () => {
    expect(lastNameJaccard(['Doe, Jane', 'Smith, Bob'], ['Jane Doe', 'Bob Smith'])).toBe(1);
  });

  it('is 0.5 when half the union overlaps', () => {
    expect(lastNameJaccard(['Doe, Jane', 'Smith, Bob', 'Ng, Ada'], ['Jane Doe', 'Bob Smith', 'Eve Lee'])).toBe(0.5);
  });

  it('is 0 when either list is empty', () => {
    expect(lastNameJaccard([], ['Jane Doe'])).toBe(0);
    expect(lastNameJaccard(null, undefined)).toBe(0);
  });
});

const paper = (over: Partial<import('./dupeDetection').DupeCheckable> = {}) => ({
  id: over.id ?? 'p1',
  title: 'The Grammar of Graphics',
  authors: ['Wilkinson, Leland'],
  year: 2005,
  journal: 'Statistics and Computing',
  doi: null,
  ...over,
});

describe('scorePair', () => {
  it('scores identical papers 1.0', () => {
    expect(scorePair(paper(), paper({ id: 'p2' }), DUPE_PRESETS.balanced).score).toBe(1);
  });

  it('short-circuits to 1.0 on DOI match even with different titles', () => {
    const a = paper({ doi: '10.1/x' });
    const b = paper({ id: 'p2', doi: 'https://doi.org/10.1/X', title: 'Completely Different' });
    const result = scorePair(a, b, DUPE_PRESETS.balanced);
    expect(result.score).toBe(1);
    expect(result.doiMatch).toBe(true);
  });

  it('excludes signals missing on either side from the weighting', () => {
    // year missing on one side: title+authors identical → still 1.0
    const result = scorePair(paper(), paper({ id: 'p2', year: null, journal: null }), DUPE_PRESETS.balanced);
    expect(result.score).toBe(1);
    expect(result.breakdown.map((s) => s.signal)).toEqual(['title', 'authors']);
  });

  it('gives year ±1 half credit', () => {
    const result = scorePair(paper(), paper({ id: 'p2', year: 2006 }), DUPE_PRESETS.balanced);
    const year = result.breakdown.find((s) => s.signal === 'year');
    expect(year?.score).toBe(0.5);
  });

  it('scores unrelated papers low', () => {
    const other = paper({
      id: 'p2',
      title: 'Attention Is All You Need',
      authors: ['Vaswani, Ashish'],
      year: 2017,
      journal: 'NeurIPS',
    });
    expect(scorePair(paper(), other, DUPE_PRESETS.balanced).score).toBeLessThan(0.3);
  });

  it('ignores disabled signals', () => {
    const config = {
      ...DUPE_PRESETS.balanced,
      signals: {
        ...DUPE_PRESETS.balanced.signals,
        title: { enabled: false, weight: 0.5 },
      },
    };
    const result = scorePair(paper({ title: 'A' }), paper({ id: 'p2', title: 'B' }), config);
    expect(result.breakdown.find((s) => s.signal === 'title')).toBeUndefined();
  });
});

describe('findDuplicateCandidates', () => {
  it('finds near-duplicate pairs across LaTeX/accent variants, sorted by score', () => {
    const pubs = [
      paper({ id: 'a', title: 'Visualization of M{\\"u}ller Data' , authors: ['M{\\"u}ller, Anna'] }),
      paper({ id: 'b', title: 'Visualization of Müller Data', authors: ['Anna Müller'] }),
      paper({ id: 'c', title: 'Attention Is All You Need', authors: ['Vaswani, Ashish'], year: 2017 }),
    ];
    const candidates = findDuplicateCandidates(pubs, DUPE_PRESETS.balanced);
    expect(candidates).toHaveLength(1);
    expect([candidates[0].left.id, candidates[0].right.id].sort()).toEqual(['a', 'b']);
  });

  it('pairs papers one year apart (blocking does not miss ±1)', () => {
    const pubs = [paper({ id: 'a', year: 2005 }), paper({ id: 'b', year: 2006 })];
    expect(findDuplicateCandidates(pubs, DUPE_PRESETS.balanced)).toHaveLength(1);
  });

  it('always pairs DOI-equal papers even when nothing else matches', () => {
    const pubs = [
      paper({ id: 'a', doi: '10.9/z', title: 'X', authors: ['A B'], year: 1990, journal: null }),
      paper({ id: 'b', doi: '10.9/z', title: 'Utterly Different', authors: ['C D'], year: 2020, journal: null }),
    ];
    expect(findDuplicateCandidates(pubs, DUPE_PRESETS.balanced)).toHaveLength(1);
  });

  it('returns empty for an empty library', () => {
    expect(findDuplicateCandidates([], DUPE_PRESETS.balanced)).toEqual([]);
  });
});

describe('DOI prefixes (one normalizer for every flow)', () => {
  it.each([
    ['https://doi.org/10.1/X'],
    ['http://doi.org/10.1/X'],
    ['http://dx.doi.org/10.1/X'],
    ['https://dx.doi.org/10.1/X'],
    ['https://www.doi.org/10.1/X'],
    ['HTTPS://DOI.ORG/10.1/X'],
    ['doi:10.1/X'],
    ['DOI: 10.1/X'],
    ['  10.1/x  '],
  ])('normalizes %s to 10.1/x', (input) => {
    expect(normalizeDoi(input)).toBe('10.1/x');
  });

  it('strips prefixes but keeps the case for lookups', () => {
    expect(stripDoiPrefix('http://dx.doi.org/10.1109/TVCG.2024.1')).toBe('10.1109/TVCG.2024.1');
  });
});

describe('findDuplicate', () => {
  const existing = [
    { id: 'a', title: 'Graph Drawing at Scale', authors: ['Ada Lovelace'], year: 2020, doi: '10.1/abc' },
    { id: 'b', title: 'A Completely Different Paper', authors: ['Grace Hopper'], year: 2021, doi: null },
  ];

  it('reports the same DOI in any prefix form as a definite duplicate', () => {
    const match = findDuplicate({ title: 'Other title', doi: 'https://doi.org/10.1/ABC' }, existing);
    expect(match).toEqual({ kind: 'doi', publication: existing[0] });
  });

  it('reports a matching title without a DOI as similar (a warning, not a block)', () => {
    const match = findDuplicate({ title: 'graph drawing at  scale', authors: ['A. Lovelace'], year: 2020 }, existing);
    expect(match?.kind).toBe('similar');
    expect(match?.publication.id).toBe('a');
  });

  it('prefers a DOI match over a similar title', () => {
    const match = findDuplicate({ title: 'Graph Drawing at Scale', doi: '10.1/other' }, [
      ...existing,
      { id: 'c', title: 'Unrelated', authors: [], year: null, doi: '10.1/other' },
    ]);
    expect(match).toMatchObject({ kind: 'doi', publication: { id: 'c' } });
  });

  it('never matches the paper being edited', () => {
    expect(findDuplicate({ title: 'Graph Drawing at Scale', doi: '10.1/abc' }, existing, { excludeId: 'a' })).toBeNull();
  });

  it('returns null when nothing is close', () => {
    expect(findDuplicate({ title: 'Something new entirely', doi: '10.9/zzz' }, existing)).toBeNull();
  });
});
