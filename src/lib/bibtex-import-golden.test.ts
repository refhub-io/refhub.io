import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseBibtexWithSkipped } from './bibtex';

// Shared with refhub-io/.netlify (tests/fixtures/bibtex-import-golden.json): the web and API
// parsers must read these entries the same way (#492).
const golden = JSON.parse(readFileSync(join(process.cwd(), 'src/lib/bibtex-import-golden.json'), 'utf8')) as {
  cases: { name: string; bibtex: string; expected: { pages: string | null; keywords: string[] | null; type: string | null; notSkipped?: string[] } }[];
};

describe('BibTeX import golden file (shared with the API)', () => {
  for (const testCase of golden.cases) {
    it(testCase.name, () => {
      const [entry] = parseBibtexWithSkipped(testCase.bibtex);
      expect(entry).toBeDefined();
      const { publication, skippedFields } = entry;
      expect(publication.pages ?? null).toBe(testCase.expected.pages);
      expect(publication.keywords ?? null).toEqual(testCase.expected.keywords);
      expect(publication.type ?? null).toBe(testCase.expected.type);
      for (const name of testCase.expected.notSkipped ?? []) expect(skippedFields).not.toContain(name);
    });
  }
});
