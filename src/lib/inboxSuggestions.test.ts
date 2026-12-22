// src/lib/inboxSuggestions.test.ts
import { describe, expect, it } from 'vitest';
import { suggestVaultForItem, suggestTagsForItem } from './inboxSuggestions';
import { findDuplicateForItem } from './inboxDedup';
import type { Publication, Tag, Vault } from '@/types/database';

function makePublication(overrides: Partial<Publication> = {}): Publication {
  return {
    id: 'pub-1', user_id: 'user-1', title: 'Deep Learning for NLP',
    authors: ['Ada Lovelace'], year: 2020, journal: null, volume: null, issue: null, pages: null,
    doi: null, url: null, abstract: null, pdf_url: null, bibtex_key: null,
    publication_type: 'article', notes: null, booktitle: null, chapter: null, edition: null,
    editor: null, howpublished: null, institution: null, number: null, organization: null,
    publisher: null, school: null, series: null, type: null, eid: null, isbn: null, issn: null,
    keywords: null, reading_state: 'unread', important: false,
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeVault(overrides: Partial<Vault> = {}): Vault {
  return {
    id: 'vault-1', user_id: 'user-1', name: 'NLP Vault', description: '', color: '#000',
    category: 'research', abstract: '', visibility: 'private', public_slug: null,
    bibbi_allowed: false, archived_at: null, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('suggestVaultForItem', () => {
  const graphs = makeVault({ id: 'graphs', name: 'graph drawing' });
  const language = makeVault({ id: 'language', name: 'language models' });
  const papers = [
    makePublication({ id: 'g1', title: 'Force-directed layout of large graphs', authors: ['A. One'], year: 2022, journal: 'NeurIPS' }),
    makePublication({ id: 'g2', title: 'Edge crossings in graph layout', authors: ['B. Two'], year: 2022, journal: 'NeurIPS' }),
    makePublication({ id: 'l1', title: 'Pretraining language models', authors: ['C. Three'], year: 2019, journal: 'ACL' }),
    makePublication({ id: 'l2', title: 'Scaling language model training', authors: ['D. Four'], year: 2020, journal: 'ACL' }),
  ];
  const inVaults = { g1: ['graphs'], g2: ['graphs'], l1: ['language'], l2: ['language'] };

  it('suggests the vault on the same topic, whatever the year and venue', () => {
    const item = { title: 'Few-shot learning with language models', authors: ['E. Five'], year: 2022, journal: 'NeurIPS' };
    expect(suggestVaultForItem(item, papers, [graphs, language], inVaults)).toBe('language');
  });

  it('suggests nothing for another topic from the same year and venue', () => {
    const item = { title: 'Causal discovery from time series', authors: ['E. Five'], year: 2022, journal: 'NeurIPS' };
    expect(suggestVaultForItem(item, papers, [graphs, language], inVaults)).toBeNull();
  });

  it('suggests a weak fit only when no other vault comes close', () => {
    const titles = { a1: 'Training dogs', a2: 'Training horses', r1: 'Training for marathons', r2: 'Training for sprints' };
    const about = Object.entries(titles).map(([id, title]) => makePublication({ id, title, authors: ['F. Six'] }));
    const animals = makeVault({ id: 'animals', name: 'pets' });
    const running = makeVault({ id: 'running', name: 'athletics' });
    const map = { ...inVaults, a1: ['animals'], a2: ['animals'], r1: ['running'], r2: ['running'] };
    const item = { title: 'Training robots' };
    const graphPapers = papers.slice(0, 2);
    expect(suggestVaultForItem(item, [...graphPapers, ...about.slice(0, 2)], [graphs, animals], map)).toBe('animals');
    expect(suggestVaultForItem(item, [...graphPapers, ...about], [graphs, animals, running], map)).toBeNull();
  });

  it('goes by the vault\'s name too, so one without papers can be suggested', () => {
    const item = { title: 'Squarified treemaps' };
    expect(suggestVaultForItem(item, papers, [graphs, makeVault({ id: 'treemaps', name: 'treemaps' })], inVaults)).toBe('treemaps');
  });

  it('works when all the papers are in one vault and share the topic\'s words', () => {
    const item = { title: 'Interactive graph layout', authors: ['E. Five'] };
    expect(suggestVaultForItem(item, papers.slice(0, 2), [makeVault({ id: 'graphs', name: 'my library' })], inVaults)).toBe('graphs');
  });

  it('does not favor a large vault for having many papers that are a little alike', () => {
    const many = Array.from({ length: 40 }, (_, i) => makePublication({ id: `m${i}`, title: `Layout study ${'abcdefghij'[i % 10].repeat(4)} graphs models ${'klmnopqrst'[i % 10].repeat(5)}`, authors: ['X'] }));
    const map = { ...inVaults, ...Object.fromEntries(many.map(({ id }) => [id, ['graphs']])) };
    const item = { title: 'Pretraining language models for dialogue', authors: ['E. Five'] };
    expect(suggestVaultForItem(item, [...papers, ...many], [graphs, language], map)).toBe('language');
  });

  it('suggests a duplicate\'s own vault, and only one that can be filed into', () => {
    const item = { title: 'Edge crossings in graph layout', authors: ['B. Two'], year: 2022 };
    const renamed = makeVault({ id: 'graphs', name: 'to read' });
    expect(suggestVaultForItem(item, papers, [language, renamed], inVaults)).toBe('graphs');
    expect(suggestVaultForItem(item, papers, [language], inVaults)).toBeNull();
  });

  it('returns null when no vault clears the minimum threshold', () => {
    const pub = makePublication({ id: 'pub-1', authors: ['Someone Else'], title: 'Unrelated Topic' });
    const result = suggestVaultForItem(
      { title: 'Completely Different Subject', authors: ['A Third Person'] },
      [pub],
      [makeVault()],
      { 'pub-1': ['vault-1'] },
    );
    expect(result).toBeNull();
  });

  it('returns null for an empty library', () => {
    expect(suggestVaultForItem({ title: 'Anything' }, [], [], {})).toBeNull();
  });
});

const tag = (id: string, name: string, vault_id = 'vault-1') => ({ id, name, vault_id }) as Tag;

describe('suggestTagsForItem', () => {
  const papers = [
    makePublication({ id: 'q1', title: 'Quantization of neural network weights', authors: ['A. One'] }),
    makePublication({ id: 'q2', title: 'Low-bit quantization for inference', authors: ['B. Two'] }),
    makePublication({ id: 'g1', title: 'Drawing large graphs', authors: ['C. Three'], year: 2022, journal: 'NeurIPS' }),
  ];
  const inVault = { q1: ['vault-1'], q2: ['vault-1'], g1: ['vault-1'] };
  const tagged = { q1: ['t-quant'], q2: ['t-quant'], g1: ['t-graphs'] };
  const tags = [tag('t-quant', 'quantization'), tag('t-graphs', 'graphs'), tag('t-else', 'quantization', 'vault-2')];

  it('suggests tags of the suggested vault that fit the topic', () => {
    const item = { title: 'Accurate quantization of transformers', authors: ['D. Four'] };
    expect(suggestTagsForItem(item, 'vault-1', papers, inVault, tagged, tags)).toEqual(['t-quant']);
  });

  it('is not fooled by the same year and venue', () => {
    const item = { title: 'Causal discovery from time series', authors: ['D. Four'], year: 2022, journal: 'NeurIPS' };
    expect(suggestTagsForItem(item, 'vault-1', papers, inVault, tagged, tags)).toEqual([]);
  });

  it('returns an empty array when suggestedVaultId is null', () => {
    expect(suggestTagsForItem({ title: 'X' }, null, [], {}, {}, [])).toEqual([]);
  });
});

describe('vault/tag suggestion agrees with duplicate detection', () => {
  // Regression test: a paper correctly flagged as a duplicate could still get no vault/tag
  // suggestion at all, when each was scored by its own measure of how similar the papers were.
  it('a paper findDuplicateForItem flags as a duplicate also gets a vault suggestion from the same match', () => {
    const pub = makePublication({
      id: 'pub-1',
      title: 'Deep Learning for Natural Language Processing',
      authors: ['Ada Lovelace', 'Grace Hopper'],
      year: 2020,
    });
    const parsedFields: Partial<Publication> = {
      title: 'Deep Learning for Natural Language Processing',
      authors: ['Ada Lovelace', 'Grace Hopper'],
      year: 2020,
    };
    const vaults = [makeVault({ id: 'vault-1' })];
    const publicationVaultsMap = { 'pub-1': ['vault-1'] };
    const publicationTagsMap = { 'pub-1': ['tag-nlp'] };

    const duplicate = findDuplicateForItem(parsedFields, [pub]);
    expect(duplicate?.id).toBe('pub-1');

    const suggestedVaultId = suggestVaultForItem(parsedFields, [pub], vaults, publicationVaultsMap);
    expect(suggestedVaultId).toBe('vault-1');

    const suggestedTags = suggestTagsForItem(parsedFields, suggestedVaultId, [pub], publicationVaultsMap, publicationTagsMap, [tag('tag-nlp', 'nlp')]);
    expect(suggestedTags).toEqual(['tag-nlp']);
  });
});
