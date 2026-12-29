// An inbox item's DOI and its doi.org link: to check a paper before filing it (#551).
import { describe, expect, it } from 'vitest';
import { doiHref, inboxItemDoi } from './inboxContext';
import type { InboxItem } from '@/types/database';

const item = (over: { doi?: string | null; source_ref?: string | null; source_type?: string }) => ({
  parsed_fields: { title: 'A paper', doi: over.doi ?? undefined },
  source_ref: over.source_ref ?? undefined,
}) as Pick<InboxItem, 'parsed_fields' | 'source_ref'>;

describe('inboxItemDoi', () => {
  it("is the item's own DOI, without a doi.org or doi: prefix", () => {
    expect(inboxItemDoi(item({ doi: 'https://doi.org/10.1056/NEJMoa2034577' }))).toBe('10.1056/NEJMoa2034577');
    expect(inboxItemDoi(item({ doi: 'doi:10.1/x' }))).toBe('10.1/x');
  });

  it('else a DOI-looking source_ref (a DOI capture keeps what was typed there)', () => {
    expect(inboxItemDoi(item({ source_ref: 'https://doi.org/10.1126/science.1225829' }))).toBe('10.1126/science.1225829');
    expect(inboxItemDoi(item({ source_ref: '10.1/x' }))).toBe('10.1/x');
  });

  it("nothing when there's no DOI: an arXiv or Semantic Scholar link, a manual entry", () => {
    expect(inboxItemDoi(item({ source_ref: 'https://arxiv.org/abs/2312.00752', source_type: 'arxiv' }))).toBeNull();
    expect(inboxItemDoi(item({ source_ref: null, source_type: 'manual' }))).toBeNull();
    expect(inboxItemDoi(item({ doi: '' }))).toBeNull();
  });
});

describe('doiHref', () => {
  it('is a doi.org link, or nothing for something that is not a DOI', () => {
    expect(doiHref('10.1056/NEJMoa2034577')).toBe('https://doi.org/10.1056/NEJMoa2034577');
    expect(doiHref('10.1/a b')).toBe('https://doi.org/10.1/a%20b');
    expect(doiHref('javascript:alert(1)')).toBeNull();
    expect(doiHref(null)).toBeNull();
  });
});
