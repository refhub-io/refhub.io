import { describe, expect, it } from 'vitest';
import { typeFieldsFor } from './publicationTypeFields';

const keys = (type: string | null | undefined) => typeFieldsFor(type as never).map((field) => field.key);

describe('typeFieldsFor', () => {
  it('gives each publication type its BibTeX fields, in form order', () => {
    expect(keys('article')).toEqual(['issn', 'eid']);
    expect(keys('book')).toEqual(['editor', 'publisher', 'series', 'edition', 'isbn']);
    expect(keys('inbook')).toEqual(['editor', 'publisher', 'booktitle', 'series', 'edition', 'chapter', 'isbn']);
    expect(keys('incollection')).toEqual(['editor', 'publisher', 'booktitle', 'series', 'isbn']);
    expect(keys('inproceedings')).toEqual(['booktitle']);
    expect(keys('conference')).toEqual(['booktitle']);
    expect(keys('proceedings')).toEqual(['editor', 'publisher', 'series', 'organization', 'isbn']);
    expect(keys('manual')).toEqual(['publisher', 'edition', 'organization', 'isbn']);
    expect(keys('booklet')).toEqual(['publisher', 'howpublished']);
    expect(keys('misc')).toEqual(['howpublished']);
    expect(keys('phdthesis')).toEqual(['school', 'type']);
    expect(keys('mastersthesis')).toEqual(['school', 'type']);
    expect(keys('techreport')).toEqual(['institution', 'type']);
  });

  it('gives no fields without a type', () => {
    expect(keys(undefined)).toEqual([]);
    expect(keys(null)).toEqual([]);
    expect(keys('unpublished')).toEqual([]);
  });
});
