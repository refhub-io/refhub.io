import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { Publication } from '@/types/database';

vi.mock('@/lib/toast', () => ({ showToast: vi.fn() }));

import { useSavePublication, type PaperWriter, type UseSavePublicationOptions } from './useSavePublication';
import { showToast } from '@/lib/toast';

const paper = { id: 'p1', title: 'Attention', authors: ['Vaswani'], year: 2017, bibtex_key: 'vaswani2017' } as Publication;
const toasts = () => vi.mocked(showToast).mock.calls.map((c) => c[0]);

let write: { fields: ReturnType<typeof vi.fn>; tags: ReturnType<typeof vi.fn>; pdf: ReturnType<typeof vi.fn> };
const setEditingPublication = vi.fn();
const onSaved = vi.fn();

const save = (over: Partial<UseSavePublicationOptions> = {}) => renderHook(() => useSavePublication({
  userId: 'me',
  editingPublication: paper,
  setEditingPublication,
  pdfUrlOf: () => 'https://drive.google.com/file/d/old/view',
  write: write as unknown as PaperWriter,
  onSaved,
  ...over,
})).result.current;

beforeEach(() => {
  write = {
    fields: vi.fn(async (_p, data) => ({ ...data, updated_at: 'now' })),
    tags: vi.fn(async () => {}),
    pdf: vi.fn(async () => {}),
  };
  setEditingPublication.mockClear();
  onSaved.mockClear();
  vi.mocked(showToast).mockClear();
});

describe('useSavePublication', () => {
  it('saves the fields, tags and a changed PDF link, then says so', async () => {
    await save()({ title: 'Attention!' }, ['t1'], undefined, false, 'https://drive.google.com/file/d/new/view', null);
    expect(write.fields).toHaveBeenCalledWith(paper, { title: 'Attention!', bibtex_key: expect.any(String) });
    expect(write.tags).toHaveBeenCalledWith(paper, ['t1']);
    expect(write.pdf).toHaveBeenCalledWith(paper, 'https://drive.google.com/file/d/new/view');
    expect(setEditingPublication).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', title: 'Attention!', updated_at: 'now' }));
    expect(onSaved).toHaveBeenCalledWith(paper, { isAutoSave: false });
    expect(toasts()).toEqual([expect.objectContaining({ title: 'Paper updated ✨' })]);
  });

  it('keeps a given citation key and generates a missing one', async () => {
    await save()({ title: 'x', bibtex_key: 'mine' }, []);
    expect(write.fields.mock.calls[0][1].bibtex_key).toBe('mine');
    await save()({ title: 'x', bibtex_key: '' }, []);
    expect(write.fields.mock.calls[1][1].bibtex_key).toBeTruthy();
  });

  it('writes no PDF link when it is unchanged or not given (autosave), and autosaves quietly', async () => {
    await save()({ title: 'x' }, [], undefined, false, 'https://drive.google.com/file/d/old/view');
    await save({ pdfUrlOf: () => undefined })({ title: 'x' }, [], undefined, false, '');
    await save()({ title: 'x' }, [], undefined, true, undefined);
    expect(write.pdf).not.toHaveBeenCalled();
    expect(toasts()).toHaveLength(2);
  });

  it('clears a PDF link', async () => {
    await save()({ title: 'x' }, [], undefined, false, '');
    expect(write.pdf).toHaveBeenCalledWith(paper, null);
  });

  it('reports a failed save and rethrows, so the dialog keeps the edits', async () => {
    write.fields.mockRejectedValueOnce(new Error('save rejected'));
    await expect(save()({ title: 'x' }, ['t1'])).rejects.toThrow('save rejected');
    expect(write.tags).not.toHaveBeenCalled();
    expect(setEditingPublication).not.toHaveBeenCalled();
    expect(toasts()).toEqual([expect.objectContaining({ title: 'Could not save paper', description: 'save rejected', severity: 'error' })]);
  });

  it('says which part failed when the fields saved but the tags or PDF link didn’t', async () => {
    write.tags.mockRejectedValueOnce(new Error('tags rejected'));
    write.pdf.mockRejectedValueOnce(new Error('pdf rejected'));
    await expect(save()({ title: 'x' }, ['t1'], undefined, false, 'https://drive.google.com/file/d/new/view')).rejects.toThrow('tags rejected');
    expect(write.pdf).toHaveBeenCalled();
    expect(setEditingPublication).toHaveBeenCalled();
    expect(toasts()).toEqual([expect.objectContaining({ title: 'Paper saved, but not its tags or Drive PDF link', severity: 'error' })]);
  });

  it('refuses without edit rights or an open paper', async () => {
    await expect(save({ canEdit: false })({ title: 'x' }, [])).rejects.toThrow();
    await expect(save({ editingPublication: null })({ title: 'x' }, [])).rejects.toThrow();
    expect(write.fields).not.toHaveBeenCalled();
  });
});
