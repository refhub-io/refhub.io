import { expect, it } from 'vitest';
import type { PublicationTag } from '@/types/database';
import { tagIdsByPaper } from './tagIdsByPaper';

it('groups tags by vault copy or library paper, with an entry for every paper', () => {
  const link = (vault_publication_id: string | null, publication_id: string | null, tag_id: string) => ({ vault_publication_id, publication_id, tag_id }) as PublicationTag;
  expect(tagIdsByPaper([link('copy', null, 't1'), link('copy', 'library', 't2'), link(null, 'library', 't3'), link('gone', null, 't4')], [{ id: 'copy' }, { id: 'library' }, { id: 'bare' }]))
    .toEqual({ copy: ['t1', 't2'], library: ['t3'], bare: [] });
});
