import { describe, expect, it } from 'vitest';
import { buildEntryIdResolver } from './publicationAggregate';
import type { Publication } from '@/types/database';

function makePub(overrides: Partial<Publication> = {}): Publication {
  return {
    id: 'p1', user_id: 'u1', title: 'Title', authors: ['A'], year: 2020,
    journal: null, volume: null, issue: null, pages: null, doi: null, url: null,
    abstract: null, pdf_url: null, bibtex_key: null, publication_type: 'article',
    notes: null, booktitle: null, chapter: null, edition: null, editor: null,
    howpublished: null, institution: null, number: null, organization: null,
    publisher: null, school: null, series: null, type: null, eid: null,
    isbn: null, issn: null, keywords: null, reading_state: 'unread', important: false,
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('buildEntryIdResolver', () => {
  const publications = [
    makePub({ id: 'p1' }),
    { ...makePub({ id: 'vp-stand-in' }), original_publication_id: 'p9' } as Publication,
    makePub({ id: 'vp-standalone' }),
  ];
  const links = [
    { id: 'vp-of-p1', vault_id: 'vault-a', original_publication_id: 'p1' },
    { id: 'vp-stand-in', vault_id: 'vault-b', original_publication_id: 'p9' },
    { id: 'vp-also-p9', vault_id: 'vault-c', original_publication_id: 'p9' },
    { id: 'vp-standalone', vault_id: 'vault-a', original_publication_id: null },
  ];
  const entryId = buildEntryIdResolver(publications, links);

  it("maps a copy to its canonical paper's entry", () => expect(entryId('vp-of-p1')).toBe('p1'));
  it("maps every copy of an unreadable paper, and that paper's id, to its stand-in", () => {
    expect(['vp-stand-in', 'vp-also-p9', 'p9'].map(entryId)).toEqual(['vp-stand-in', 'vp-stand-in', 'vp-stand-in']);
  });
  it('leaves canonical papers, standalone copies and unknown ids as they are', () => {
    expect(['p1', 'vp-standalone', 'unknown'].map(entryId)).toEqual(['p1', 'vp-standalone', 'unknown']);
  });
});
