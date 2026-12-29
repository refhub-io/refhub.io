import { describe, expect, it } from 'vitest';
import { findCitedPublication, hasCopyAmong } from './publicationMatching';
import { findDuplicate } from './dupeDetection';
import type { Publication } from '@/types/database';
import type { SSPaper } from '@/lib/semanticScholar';

function makePub(overrides: Partial<Publication> = {}): Publication {
  return {
    id: 'p1', user_id: 'u1', title: 'A Paper', authors: ['A. Author'], year: 2020,
    journal: null, volume: null, issue: null, pages: null, doi: '10.1/abc', url: null,
    abstract: null, pdf_url: null, bibtex_key: null, publication_type: 'article', notes: null,
    booktitle: null, chapter: null, edition: null, editor: null, howpublished: null,
    institution: null, number: null, organization: null, publisher: null, school: null,
    series: null, type: null, eid: null, isbn: null, issn: null, keywords: null,
    reading_state: 'unread', important: false, created_at: '', updated_at: '',
    ...overrides,
  };
}

function makeSSPaper(overrides: Partial<SSPaper> = {}): SSPaper {
  return {
    paperId: 'ss1', title: 'A Paper', authors: [], year: 2020, venue: null,
    citationCount: null, externalIds: null, abstract: null, url: null, openAccessPdfUrl: null,
    ...overrides,
  };
}

describe('findCitedPublication (#430)', () => {
  // Semantic Scholar lists all 31 authors; the vault's copy has two of them, and no DOI.
  const others = Array.from({ length: 29 }, (_, i) => ({ name: `Coauthor Number${String.fromCharCode(97 + (i % 26))}${i}` }));
  const gpt3 = makeSSPaper({
    title: 'Language Models are Few-Shot Learners', year: 2020, externalIds: { DOI: '10.48550/arXiv.2005.14165' },
    authors: [{ name: 'Tom B. Brown' }, { name: 'Benjamin Mann' }, ...others],
  });
  const partial = makePub({ id: 'gpt3', doi: null, title: 'Language Models are Few-Shot Learners', authors: ['Brown, Tom', 'Mann, Benjamin'] });

  it('finds a vault paper that lists only some of the authors', () => {
    expect(findCitedPublication(gpt3, [partial])?.id).toBe('gpt3');
  });

  it('finds it when the citation is the side with the partial list', () => {
    const full = makePub({ id: 'full', doi: null, title: gpt3.title, authors: gpt3.authors.map((a) => a.name) });
    expect(findCitedPublication({ ...gpt3, externalIds: null, authors: gpt3.authors.slice(0, 2) }, [full])?.id).toBe('full');
  });

  it('ignores the placeholder for the authors left out', () => {
    expect(findCitedPublication(gpt3, [{ ...partial, authors: ['Brown, Tom', 'others'] }])?.id).toBe('gpt3');
    expect(findCitedPublication(gpt3, [{ ...partial, authors: ['others'] }])).toBeNull();
  });

  it('leaves duplicate detection as strict as it was', () => {
    const checkable = { title: gpt3.title, authors: gpt3.authors.map((a) => a.name), year: gpt3.year, doi: gpt3.externalIds?.DOI ?? null };
    expect(findDuplicate(checkable, [partial])).toBeNull();
  });

  it('prefers a strict match over a partial one, whatever their order', () => {
    const full = makePub({ id: 'full', doi: null, title: gpt3.title, authors: gpt3.authors.map((a) => a.name) });
    expect(findCitedPublication(gpt3, [partial, full])?.id).toBe('full');
  });

  it.each([
    ['different authors', { authors: ['Someone Else', 'Another Person'] }],
    ['a title that only resembles it', { title: 'Language Models are Zero-Shot Learners' }],
    ['a different year', { year: 2012 }],
  ])('does not match %s', (_, overrides) => {
    expect(findCitedPublication(gpt3, [{ ...partial, ...overrides }])).toBeNull();
  });

  it('is the same rule for two copies within the vault', () => {
    const full = makePub({ id: 'full', doi: null, title: gpt3.title, authors: gpt3.authors.map((a) => a.name) });
    expect(hasCopyAmong(full, [partial])).toBe(true);
    expect(hasCopyAmong(full, [{ ...partial, title: 'Another Paper Entirely' }])).toBe(false);
  });
});
