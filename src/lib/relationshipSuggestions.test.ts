import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Publication, PublicationRelation } from '@/types/database';
import type { SSPaper } from '@/lib/semanticScholar';

const mockLookupPaperByDOI = vi.fn();
const mockGetReferences = vi.fn();
const mockGetCitations = vi.fn();

vi.mock('@/lib/semanticScholar', () => ({
  lookupPaperByDOI: (...args: unknown[]) => mockLookupPaperByDOI(...args),
  getReferences: (...args: unknown[]) => mockGetReferences(...args),
  getCitations: (...args: unknown[]) => mockGetCitations(...args),
}));

import {
  fetchCitationGraph,
  buildSuggestionsFromCitationGraph,
  findRelationshipSuggestions,
  withoutExistingRelations,
} from './relationshipSuggestions';

afterEach(() => {
  vi.clearAllMocks();
});

function makePub(overrides: Partial<Publication> = {}): Publication {
  return {
    id: 'self', user_id: 'u1', title: 'Self Paper', authors: [], year: 2020,
    journal: null, volume: null, issue: null, pages: null, doi: '10.1/self', url: null,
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
    paperId: 'ss1', title: 'Untitled', authors: [], year: null, venue: null,
    citationCount: null, externalIds: null, abstract: null, url: null, openAccessPdfUrl: null,
    ...overrides,
  };
}

function makeRelation(overrides: Partial<PublicationRelation> = {}): PublicationRelation {
  return {
    id: 'r1', publication_id: 'a', related_publication_id: 'b', relation_type: 'cites',
    created_at: '', created_by: 'u1', ...overrides,
  };
}

describe('fetchCitationGraph', () => {
  it('returns null when the DOI cannot be resolved to a paper id', async () => {
    mockLookupPaperByDOI.mockResolvedValueOnce(null);
    expect(await fetchCitationGraph('10.1/missing')).toBeNull();
  });

  it('fetches references and citations for the resolved paper id', async () => {
    mockLookupPaperByDOI.mockResolvedValueOnce('DOI:10.1/self');
    mockGetReferences.mockResolvedValueOnce([makeSSPaper({ title: 'Ref' })]);
    mockGetCitations.mockResolvedValueOnce([makeSSPaper({ title: 'Cite' })]);

    const graph = await fetchCitationGraph('10.1/self');

    expect(mockGetReferences).toHaveBeenCalledWith('DOI:10.1/self');
    expect(mockGetCitations).toHaveBeenCalledWith('DOI:10.1/self');
    expect(graph?.references[0].title).toBe('Ref');
    expect(graph?.citations[0].title).toBe('Cite');
  });
});

describe('buildSuggestionsFromCitationGraph', () => {
  const self = { id: 'self', title: 'Self Paper' };

  it('suggests an outgoing edge when a reference matches a vault paper', () => {
    const vault = [makePub({ id: 'target', doi: '10.1/target', title: 'Target Paper' })];
    const graph = { references: [makeSSPaper({ title: 'Target Paper', externalIds: { DOI: '10.1/target' } })], citations: [] };

    const suggestions = buildSuggestionsFromCitationGraph(self, graph, vault, []);

    expect(suggestions).toEqual([
      { sourcePublicationId: 'self', sourceTitle: 'Self Paper', targetPublicationId: 'target', targetTitle: 'Target Paper', discoveredVia: 'references' },
    ]);
  });

  it('suggests an incoming edge when a citation matches a vault paper', () => {
    const vault = [makePub({ id: 'citer', doi: '10.1/citer', title: 'Citer Paper' })];
    const graph = { references: [], citations: [makeSSPaper({ title: 'Citer Paper', externalIds: { DOI: '10.1/citer' } })] };

    const suggestions = buildSuggestionsFromCitationGraph(self, graph, vault, []);

    expect(suggestions).toEqual([
      { sourcePublicationId: 'citer', sourceTitle: 'Citer Paper', targetPublicationId: 'self', targetTitle: 'Self Paper', discoveredVia: 'citations' },
    ]);
  });

  it('does not suggest an edge that already exists, in either direction', () => {
    const vault = [makePub({ id: 'target', doi: '10.1/target', title: 'Target Paper' })];
    const graph = { references: [makeSSPaper({ title: 'Target Paper', externalIds: { DOI: '10.1/target' } })], citations: [] };
    const existing = [makeRelation({ publication_id: 'self', related_publication_id: 'target' })];

    expect(buildSuggestionsFromCitationGraph(self, graph, vault, existing)).toEqual([]);
  });

  it('does not suggest an edge to a paper not in the vault', () => {
    const graph = { references: [makeSSPaper({ title: 'Unrelated', externalIds: { DOI: '10.1/unrelated' } })], citations: [] };
    expect(buildSuggestionsFromCitationGraph(self, graph, [], [])).toEqual([]);
  });

  it('never suggests a self-edge', () => {
    const vault = [makePub({ id: 'self', doi: '10.1/self', title: 'Self Paper' })];
    const graph = { references: [makeSSPaper({ title: 'Self Paper', externalIds: { DOI: '10.1/self' } })], citations: [] };
    expect(buildSuggestionsFromCitationGraph(self, graph, vault, [])).toEqual([]);
  });

  it('dedupes the same pair found via both references and citations', () => {
    const vault = [makePub({ id: 'other', doi: '10.1/other', title: 'Other Paper' })];
    const matched = makeSSPaper({ title: 'Other Paper', externalIds: { DOI: '10.1/other' } });
    const graph = { references: [matched], citations: [matched] };

    expect(buildSuggestionsFromCitationGraph(self, graph, vault, [])).toHaveLength(1);
  });
});

describe('existing relations to another copy of the same paper', () => {
  const self = { id: 'self', title: 'Self Paper' };
  // The vault holds the cited paper twice: 'copy-a' (what the citation graph matches first) and
  // 'copy-b' (what the existing relation points at).
  const copyA = makePub({ id: 'copy-a', doi: '10.1/target', title: 'Target Paper' });
  const copyB = makePub({ id: 'copy-b', doi: 'https://doi.org/10.1/TARGET', title: 'Target Paper' });
  const graph = { references: [makeSSPaper({ title: 'Target Paper', externalIds: { DOI: '10.1/target' } })], citations: [] };

  it('are not suggested again', () => {
    const existing = [makeRelation({ publication_id: 'self', related_publication_id: 'copy-b' })];
    expect(buildSuggestionsFromCitationGraph(self, graph, [copyA, copyB], existing)).toEqual([]);
  });

  it('match a copy by title, author and year when it has no DOI', () => {
    const noDoi = makePub({ id: 'copy-b', doi: null, title: 'Target Paper' });
    const existing = [makeRelation({ publication_id: 'copy-b', related_publication_id: 'self' })];
    expect(buildSuggestionsFromCitationGraph(self, graph, [copyA, noDoi], existing)).toEqual([]);
  });

  it('leave a relation to a different paper alone', () => {
    const other = makePub({ id: 'other', doi: '10.1/other', title: 'A Different Paper' });
    const existing = [makeRelation({ publication_id: 'self', related_publication_id: 'other' })];
    expect(buildSuggestionsFromCitationGraph(self, graph, [copyA, other], existing)).toHaveLength(1);
  });
});

describe('withoutExistingRelations', () => {
  const vault = [makePub({ id: 'a', doi: '10.1/a', title: 'Paper A' }), makePub({ id: 'b', doi: '10.1/b', title: 'Paper B' })];
  const suggestions = [
    { sourcePublicationId: 'self', sourceTitle: 'Self Paper', targetPublicationId: 'a', targetTitle: 'Paper A', discoveredVia: 'references' as const },
    { sourcePublicationId: 'b', sourceTitle: 'Paper B', targetPublicationId: 'self', targetTitle: 'Self Paper', discoveredVia: 'citations' as const },
  ];

  it('drops suggestions a relation added since now covers, in either direction', () => {
    expect(withoutExistingRelations(suggestions, 'self', [], vault)).toHaveLength(2);
    const later = [makeRelation({ publication_id: 'a', related_publication_id: 'self' })];
    expect(withoutExistingRelations(suggestions, 'self', later, vault).map((s) => s.sourcePublicationId)).toEqual(['b']);
  });
});

describe('findRelationshipSuggestions', () => {
  it('returns an empty list when the paper has no DOI', async () => {
    expect(await findRelationshipSuggestions({ id: 'self', doi: null, title: 'Self' }, [], [])).toEqual([]);
    expect(mockLookupPaperByDOI).not.toHaveBeenCalled();
  });

  it('returns an empty list when the DOI cannot be resolved', async () => {
    mockLookupPaperByDOI.mockResolvedValueOnce(null);
    expect(await findRelationshipSuggestions({ id: 'self', doi: '10.1/self', title: 'Self' }, [], [])).toEqual([]);
  });

  it('fetches and builds suggestions end to end', async () => {
    mockLookupPaperByDOI.mockResolvedValueOnce('DOI:10.1/self');
    mockGetReferences.mockResolvedValueOnce([makeSSPaper({ title: 'Target Paper', externalIds: { DOI: '10.1/target' } })]);
    mockGetCitations.mockResolvedValueOnce([]);
    const vault = [makePub({ id: 'target', doi: '10.1/target', title: 'Target Paper' })];

    const suggestions = await findRelationshipSuggestions({ id: 'self', doi: '10.1/self', title: 'Self Paper' }, vault, []);

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].targetPublicationId).toBe('target');
  });
});

describe('vault papers with partial author lists and no DOI (#430)', () => {
  const self = { id: 'self', title: 'Self Paper' };
  const names = ['Tom Brown', 'Benjamin Mann', 'Nick Ryder', 'Melanie Subbiah', 'Jared Kaplan', 'Prafulla Dhariwal'];
  const cited = makeSSPaper({ title: 'Language Models are Few-Shot Learners', year: 2020, authors: names.map((name) => ({ name })), externalIds: { DOI: '10.1/gpt3' } });
  const graph = { references: [cited], citations: [] };
  const partial = makePub({ id: 'partial', doi: null, title: cited.title, authors: names.slice(0, 2) });

  it('are suggested', () => {
    expect(buildSuggestionsFromCitationGraph(self, graph, [partial], []).map((s) => s.targetPublicationId)).toEqual(['partial']);
  });

  it('are not suggested when the relation points at the full copy of the same paper, or the reverse', () => {
    const full = makePub({ id: 'full', doi: '10.1/gpt3', title: cited.title, authors: names });
    expect(buildSuggestionsFromCitationGraph(self, graph, [partial, full], [makeRelation({ publication_id: 'self', related_publication_id: 'partial' })])).toEqual([]);
  });
});
