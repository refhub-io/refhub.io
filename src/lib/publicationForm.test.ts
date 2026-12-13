import { describe, expect, it } from 'vitest';
import type { Publication } from '@/types/database';
import { emptyPublicationForm, formToSaveData, mergeExternalChanges, publicationToForm, splitCommaList } from './publicationForm';

const paper = {
  id: 'vp-1', title: 'A paper', authors: ['Ada Lovelace'], year: 2020, journal: null, doi: '10.1/x', notes: null,
  publication_type: null, editor: null, keywords: ['ml'], reading_state: 'read', important: true,
} as unknown as Publication;

describe('publication form', () => {
  it('starts a new paper empty, as an article', () => {
    const form = emptyPublicationForm();
    expect(form).toMatchObject({ title: '', authors: [], editor: [], keywords: [], publication_type: 'article', reading_state: 'unread', important: false });
    expect(emptyPublicationForm()).not.toBe(form);
  });

  it('fills the form from a paper, with empty text and lists for what it lacks', () => {
    expect(publicationToForm(paper)).toMatchObject({
      id: 'vp-1', title: 'A paper', authors: ['Ada Lovelace'], year: 2020, journal: '', doi: '10.1/x', notes: '',
      publication_type: 'article', editor: [], keywords: ['ml'], reading_state: 'read', important: true,
    });
  });

  it('takes changes made elsewhere into the fields not edited here', () => {
    const form = { ...publicationToForm(paper), title: 'My title', notes: 'my notes' };
    const changed = { ...paper, title: 'Their title', notes: 'their notes', year: 2021 } as Publication;
    expect(mergeExternalChanges(form, changed, new Set(['title']))).toMatchObject({ title: 'My title', notes: 'their notes', year: 2021 });
  });

  it('splits comma-separated lists, dropping blanks', () => {
    expect(splitCommaList(' Ada Lovelace,, Alan Turing , ')).toEqual(['Ada Lovelace', 'Alan Turing']);
    expect(splitCommaList('')).toEqual([]);
  });

  it('saves the form with its lists split', () => {
    expect(formToSaveData({ title: 'T' }, { authors: 'A, B', editor: '', keywords: 'x' })).toEqual({ title: 'T', authors: ['A', 'B'], editor: [], keywords: ['x'] });
  });
});
