import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { Publication } from '@/types/database';
import { usePublicationForm } from './usePublicationForm';

const paper = (extra: Partial<Publication> = {}) => ({
  id: 'vp-1', title: 'A paper', authors: ['Ada Lovelace', 'Alan Turing'], editor: ['Grace Hopper'], keywords: ['ml'], notes: 'n',
  ...extra,
}) as unknown as Publication;

type Props = { open: boolean; publication: Publication | null };
const setup = (initial: Props) => renderHook((p: Props) => usePublicationForm(p.open, p.publication), { initialProps: initial });

describe('usePublicationForm', () => {
  it('resets when the dialog opens or moves to another paper, not while it stays on one', () => {
    const { result } = setup({ open: false, publication: null });
    const reset = (open: boolean, id: string | null) => result.current.shouldReset(open, id);
    expect(reset(true, 'vp-1')).toBe(true); // opens
    expect(reset(true, 'vp-1')).toBe(false); // stays
    expect(reset(true, 'vp-2')).toBe(true); // switches
    expect(reset(false, 'vp-2')).toBe(false); // closes on the same paper
    expect(reset(true, 'vp-2')).toBe(true); // opens again
  });

  it('starts over from a paper, with its lists as text and its tags', () => {
    const { result } = setup({ open: true, publication: paper() });
    act(() => { result.current.trackFieldModification('title'); });
    act(() => { result.current.resetFrom(paper(), ['tag-1']); });
    expect(result.current.formData.title).toBe('A paper');
    expect(result.current.authorsInput).toBe('Ada Lovelace, Alan Turing');
    expect(result.current.editorInput).toBe('Grace Hopper');
    expect(result.current.keywordsInput).toBe('ml');
    expect(result.current.selectedTags).toEqual(['tag-1']);
    expect(result.current.isDirty).toBe(false);
    act(() => { result.current.resetFrom(null, ['tag-1']); });
    expect(result.current.formData.title).toBe('');
    expect(result.current.authorsInput).toBe('');
    expect(result.current.selectedTags).toEqual([]);
  });

  it("takes the paper's changes from elsewhere into fields not edited here", () => {
    const { result, rerender } = setup({ open: true, publication: paper() });
    act(() => { result.current.shouldReset(true, 'vp-1'); result.current.resetFrom(paper(), []); });
    act(() => {
      result.current.setFormData((f) => ({ ...f, title: 'Mine' }));
      result.current.trackFieldModification('title');
      result.current.setAuthorsInput('Me');
      result.current.trackFieldModification('authors');
    });
    rerender({ open: true, publication: paper({ title: 'Theirs', notes: 'their notes', authors: ['Them'], keywords: ['nlp'] }) });
    expect(result.current.formData.title).toBe('Mine');
    expect(result.current.formData.notes).toBe('their notes');
    expect(result.current.authorsInput).toBe('Me');
    expect(result.current.keywordsInput).toBe('nlp');
  });

  it("doesn't take changes for a paper the form doesn't hold", () => {
    const { result, rerender } = setup({ open: true, publication: paper() });
    act(() => { result.current.shouldReset(true, 'vp-1'); result.current.resetFrom(paper(), []); });
    rerender({ open: true, publication: paper({ id: 'vp-2', title: 'Another' }) });
    expect(result.current.formData.title).toBe('A paper');
  });

  it('tracks edits until saved, and can forget one', () => {
    const { result } = setup({ open: true, publication: null });
    act(() => { result.current.trackFieldModification('notes'); result.current.trackFieldModification('title'); });
    act(() => { result.current.forgetModification('notes'); });
    expect([...result.current.modifiedFields]).toEqual(['title']);
    act(() => { result.current.markSaved(); });
    expect(result.current.isDirty).toBe(false);
  });

  it('saves with the lists split, and with the live notes for a keyboard save', () => {
    const { result } = setup({ open: true, publication: paper() });
    act(() => { result.current.resetFrom(paper(), []); });
    expect(result.current.saveData()).toMatchObject({ title: 'A paper', authors: ['Ada Lovelace', 'Alan Turing'], editor: ['Grace Hopper'], keywords: ['ml'] });
    expect(result.current.saveDataFromRefs('typed just now')).toMatchObject({ notes: 'typed just now', authors: ['Ada Lovelace', 'Alan Turing'] });
    expect(result.current.saveDataFromRefs()).toMatchObject({ notes: 'typed just now' });
  });

  it('toggles tags', () => {
    const { result } = setup({ open: true, publication: null });
    act(() => { result.current.toggleTag('a'); result.current.toggleTag('b'); result.current.toggleTag('a'); });
    expect(result.current.selectedTags).toEqual(['b']);
  });

  it('asks before leaving the page only while open with edits', () => {
    const unload = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
    const { result, rerender } = setup({ open: true, publication: null });
    expect(unload()).toBe(false);
    act(() => { result.current.trackFieldModification('title'); });
    expect(unload()).toBe(true);
    rerender({ open: false, publication: null });
    expect(unload()).toBe(false);
  });
});
