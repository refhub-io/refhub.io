import { describe, expect, it, vi } from 'vitest';

import { Publication } from '@/types/database';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(),
    },
  },
}));

vi.mock('@/lib/apiKeys', () => ({
  getBackendApiBaseUrl: vi.fn(),
}));

import { generateBibtexKey, normalizeBibtexImportText, parseBibtex, publicationToBibtex, parseBibtexWithSkipped, describeSkippedFields } from './bibtex';

const publication = (overrides: Partial<Publication> = {}): Publication => ({
  id: 'pub-1',
  user_id: 'user-1',
  title: 'Über naïve visualization & analysis',
  authors: ['Müller, Jörg', 'García, Ana'],
  year: 2024,
  journal: 'Journal of crème brûlée studies',
  volume: null,
  issue: null,
  pages: null,
  doi: null,
  url: null,
  abstract: null,
  pdf_url: null,
  bibtex_key: null,
  publication_type: 'article',
  notes: null,
  booktitle: null,
  chapter: null,
  edition: null,
  editor: null,
  howpublished: null,
  institution: null,
  number: null,
  organization: null,
  publisher: null,
  school: null,
  series: null,
  type: null,
  eid: null,
  isbn: null,
  issn: null,
  keywords: null,
  reading_state: 'unread',
  important: false,
  created_at: '2026-07-18T00:00:00.000Z',
  updated_at: '2026-07-18T00:00:00.000Z',
  ...overrides,
});

describe('normalizeBibtexImportText', () => {
  it('decodes common LaTeX accent macros to Unicode', () => {
    expect(normalizeBibtexImportText(String.raw`M{\"u}ller, Garc{\'i}a, Fran{\c c}ois, {\v S}imek`)).toBe(
      'Müller, García, François, Šimek'
    );
  });

  it('decodes common LaTeX special letter commands', () => {
    expect(normalizeBibtexImportText(String.raw`{\AE}ther, {\O}resund, Stra{\ss}e`)).toBe('Æther, Øresund, Straße');
  });
});

describe('parseBibtex', () => {
  it('normalizes LaTeX accent macros while importing fields', () => {
    const [parsed] = parseBibtex(String.raw`
      @article{muller2024,
        title = {M{\"u}ller's {\v S}tudy of Cr{\`e}me Br{\^u}l{\'e}e},
        author = {M{\"u}ller, J{\"o}rg and Garc{\'i}a, Ana},
        journal = {Proceedings of Fran{\c c}ois Research},
        year = {2024},
        keywords = {na{\"i}ve Bayes, fa{\c c}ade}
      }
    `);

    expect(parsed.title).toBe("Müller's Študy of Crème Brûlée");
    expect(parsed.authors).toEqual(['Müller, Jörg', 'García, Ana']);
    expect(parsed.journal).toBe('Proceedings of François Research');
    expect(parsed.keywords).toEqual(['naïve Bayes', 'façade']);
  });
});

describe('publicationToBibtex', () => {
  it('exports Unicode accents and BibTeX-special text as portable LaTeX escapes', () => {
    const bibtex = publicationToBibtex(publication(), ['title', 'author', 'journal']);

    expect(bibtex).toContain(String.raw`title = {{\"{U}}ber na{\"{i}}ve visualization \& analysis}`);
    expect(bibtex).toContain(String.raw`author = {M{\"{u}}ller, J{\"{o}}rg and Garc{\'{i}}a, Ana}`);
    expect(bibtex).toContain(String.raw`journal = {Journal of cr{\`{e}}me br{\^{u}}l{\'{e}}e studies}`);
  });
});

describe('generateBibtexKey', () => {
  it('strips accents from generated keys', () => {
    expect(generateBibtexKey(publication())).toBe('jorg2024uber');
  });
});

describe('parseBibtex: value forms and BibLaTeX names (same cases as the API, refhub-io/.netlify src/bibtex.js)', () => {
  it('reads year = 2026, {2026} and "2026" alike, with or without spaces', () => {
    const entries = parseBibtex('@misc{a, title={A}, year = 2026}\n@misc{b, title={B}, year={2026}}\n@misc{c, title={C}, year="2026"}\n@misc{d,title={D},year=2026}');
    expect(entries.map((e) => e.year)).toEqual([2026, 2026, 2026, 2026]);
  });

  it('keeps bare numbers in other fields too', () => {
    const [e] = parseBibtex('@article{k, title = {T}, volume = 12, number = 3, pages = {1--10}}');
    expect(e).toMatchObject({ volume: '12', issue: '3', number: '3', pages: '1--10' });
  });

  it('reads quoted values with braces inside, nested braces, # concatenation and accents', () => {
    const [e] = parseBibtex('@article{k, title = "The {LaTeX} {C}ompanion", author = {G{\\"o}del, Kurt}, abstract = {We {study {nested}} things, here.}, note = "2nd " # "ed.", year = "2004"}');
    expect(e.title).toBe('The LaTeX Companion');
    expect(e.authors).toEqual(['Gödel, Kurt']);
    expect(e.abstract).toBe('We study nested things, here.');
    expect(e.year).toBe(2004);
  });

  it("takes the year from BibLaTeX's date and the journal from journaltitle", () => {
    const [e] = parseBibtex('@article{k, title = {T}, date = {2022-05-01}, journaltitle = {Nature}}');
    expect(e).toMatchObject({ year: 2022, journal: 'Nature' });
  });

  it('links an arXiv eprint when there is no url, and never overrides one', () => {
    const [a, b] = parseBibtex('@article{a, title={A}, eprint={2201.00001}, eprinttype={arxiv}}\n@article{b, title={B}, eprint={2201.00002}, archivePrefix={arXiv}, url={https://x.example}}');
    expect(a.url).toBe('https://arxiv.org/abs/2201.00001');
    expect(b.url).toBe('https://x.example');
  });

  it('lists the fields it has no place for, without putting them on the paper', () => {
    const [entry] = parseBibtexWithSkipped('@inproceedings{k, title = {T}, year = {2020}, address = {New York}, numpages = {12}, month = apr, note = {x}}');
    expect([...entry.skippedFields].sort()).toEqual(['address', 'month', 'note', 'numpages']);
    expect(entry.publication).not.toHaveProperty('skippedFields');
    expect(describeSkippedFields([entry])).toBe('not stored (no matching field): address, month, note, numpages');
  });

  it("doesn't mistake an '=' inside a value for a new field", () => {
    const [e] = parseBibtex('@article{k, title = {a = b, c = {d}}, year = 1999}');
    expect(e).toMatchObject({ title: 'a = b, c = d', year: 1999 });
  });
});

// publications.authors is nullable (#267: the domain types now say so).
describe('a paper without authors', () => {
  it('gets a key and an entry without an author field', () => {
    const pub = publication({ authors: null, title: 'Untitled Work', year: 2020 });
    expect(() => generateBibtexKey(pub)).not.toThrow();
    expect(generateBibtexKey(pub)).toMatch(/^unknown/i);
    const entry = publicationToBibtex(pub);
    expect(entry).not.toMatch(/author\s*=/);
    expect(entry).toMatch(/title\s*=/);
  });
});
