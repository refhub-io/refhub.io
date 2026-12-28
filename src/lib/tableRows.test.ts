import { describe, expect, it } from 'vitest';
import { publicationInsert, vaultWrite } from './tableRows';

describe('publicationInsert', () => {
  it("keeps a paper's columns, sets the owner, and drops what only a vault copy has", () => {
    const row = publicationInsert({
      title: 'Attention', authors: ['A. Vaswani'], year: 2017, doi: '10.1/x', notes: 'n',
      // vault-copy fields a Publication can carry; publications has no such columns
      vault_id: 'v1', original_publication_id: 'p0', section_id: 's1', featured: true,
    } as Parameters<typeof publicationInsert>[0], 'me');
    expect(row).toEqual({ title: 'Attention', authors: ['A. Vaswani'], year: 2017, doi: '10.1/x', notes: 'n', user_id: 'me' });
  });

  it('authors default to an empty list; id and timestamps are the database’s', () => {
    const row = publicationInsert({ title: 'x', id: 'client-id', created_at: 'then' } as Parameters<typeof publicationInsert>[0], 'me');
    expect(row).toEqual({ title: 'x', authors: [], user_id: 'me' });
  });
});

describe('vaultWrite', () => {
  it("keeps a vault's columns and drops joined extras like forked_from_id", () => {
    expect(vaultWrite({ name: 'v', visibility: 'private', color: '#fff', forked_from_id: 'f1', id: 'x', user_id: 'someone' }))
      .toEqual({ name: 'v', visibility: 'private', color: '#fff' });
  });
});
