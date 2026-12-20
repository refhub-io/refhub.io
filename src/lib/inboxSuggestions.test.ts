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
    archived_at: null, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('suggestVaultForItem', () => {
  it('suggests the vault whose publications share authors with the item', () => {
    const pub = makePublication({ id: 'pub-1', authors: ['Ada Lovelace'], title: 'Deep Learning for NLP' });
    const otherVaultPub = makePublication({ id: 'pub-2', authors: ['Someone Unrelated'], title: 'Cooking Basics' });
    const vaults = [makeVault({ id: 'vault-1', name: 'NLP Vault' }), makeVault({ id: 'vault-2', name: 'Cooking' })];
    const publicationVaultsMap = { 'pub-1': ['vault-1'], 'pub-2': ['vault-2'] };

    const result = suggestVaultForItem(
      { title: 'Attention and NLP', authors: ['Ada Lovelace'] },
      [pub, otherVaultPub],
      vaults,
      publicationVaultsMap,
    );
    expect(result).toBe('vault-1');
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
