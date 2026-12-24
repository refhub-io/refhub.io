import { describe, expect, it } from 'vitest';
import { BIBLIOGRAPHIC_FIELDS, createPublicationSyncPatch, getPublicationSyncDiffs } from './publicationSync';
import { Publication } from '@/types/database';
import { SemanticScholarMetadata } from './semanticScholar';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const basePublication: Publication = {
  id: 'pub-1',
  user_id: 'user-1',
  title: 'Old title',
  authors: [],
  year: null,
  journal: null,
  volume: null,
  issue: null,
  pages: null,
  doi: '10.123/example',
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
  created_at: '2026-05-21T00:00:00Z',
  updated_at: '2026-05-21T00:00:00Z',
};

describe('publication sync patch', () => {
  it('maps all Semantic Scholar sync fields to persisted publication fields', () => {
    const metadata: SemanticScholarMetadata = {
      title: 'New title',
      authors: ['Ada Lovelace', 'Grace Hopper'],
      year: 2026,
      journal: 'Journal of Tiny Regressions',
      doi: '10.123/example',
      url: 'https://example.test/paper',
      abstract: 'Updated abstract',
      type: 'conference',
    };

    const diffs = getPublicationSyncDiffs(basePublication, metadata);
    const patch = createPublicationSyncPatch(diffs);

    expect(patch).toMatchObject({
      title: metadata.title,
      authors: metadata.authors,
      year: metadata.year,
      journal: metadata.journal,
      url: metadata.url,
      abstract: metadata.abstract,
      publication_type: metadata.type,
    });
    expect(patch).not.toHaveProperty('type');
  });
});

describe('BIBLIOGRAPHIC_FIELDS', () => {
  // The database's rollup owns the list of fields an edit syncs to a paper's other copies (#260):
  // this list has to match the one in the newest migration that defines it.
  it('matches the fields update_vault_publication_with_rollup() syncs', () => {
    const dir = join(process.cwd(), 'supabase', 'migrations');
    const newest = readdirSync(dir)
      .filter((file) => file.endsWith('.sql'))
      .sort()
      .reverse()
      .map((file) => readFileSync(join(dir, file), 'utf8'))
      .find((sql) => /FUNCTION public\.update_vault_publication_with_rollup\(/.test(sql));
    const list = /v_has_bibliographic_patch := p_patch \?\| ARRAY\[([^\]]+)\]/.exec(newest ?? '')?.[1] ?? '';
    const fields = [...list.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);

    expect(fields.length).toBeGreaterThan(0);
    expect([...BIBLIOGRAPHIC_FIELDS].sort()).toEqual(fields.sort());
  });
});

describe('fork sync fields (#297)', () => {
  // apply_fork_sync() compares and copies the same 29 fields: its list must match too.
  it('matches _fork_sync_fields() in the newest migration that defines it', () => {
    const dir = join(process.cwd(), 'supabase', 'migrations');
    const newest = readdirSync(dir)
      .filter((file) => file.endsWith('.sql'))
      .sort()
      .reverse()
      .map((file) => readFileSync(join(dir, file), 'utf8'))
      .find((sql) => /CREATE (OR REPLACE )?FUNCTION public\._fork_sync_fields\(/.test(sql)); // a GRANT on it elsewhere doesn't count
    const body = /FUNCTION public\._fork_sync_fields\(\)[\s\S]*?SELECT ARRAY\[([\s\S]*?)\]/.exec(newest ?? '')?.[1] ?? '';
    const fields = [...body.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
    expect(fields.length).toBe(29);
    expect([...BIBLIOGRAPHIC_FIELDS].sort()).toEqual(fields.sort());
  });
});

