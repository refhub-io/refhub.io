import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { Publication } from '@/types/database';

const m = vi.hoisted(() => ({
  fetchWholeLibrary: vi.fn(),
  handleError: vi.fn(),
  showToast: vi.fn(),
  replacePaperTags: vi.fn(),
  updatePublication: vi.fn(),
  updateVaultPublication: vi.fn(),
  syncDrivePdfAsset: vi.fn(),
  updatePublicationReadingState: vi.fn(),
  fetchCopyLinks: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({
  // No query of its own: which table a paper is in comes from the list, not a lookup.
  supabase: { from: (table: string) => { throw new Error(`unexpected query on ${table}`); } },
}));
vi.mock('@/lib/libraryPaging', () => ({ fetchWholeLibrary: m.fetchWholeLibrary, fetchCopyLinks: m.fetchCopyLinks }));
vi.mock('@/lib/toast', () => ({ handleError: m.handleError, showToast: m.showToast }));
vi.mock('@/lib/paperRows', () => ({ replacePaperTags: m.replacePaperTags }));
vi.mock('@/lib/paperWrites', () => ({ updatePublication: m.updatePublication, updateVaultPublication: m.updateVaultPublication }));
vi.mock('@/lib/pdfAssets', () => ({ syncDrivePdfAsset: m.syncDrivePdfAsset }));
vi.mock('@/lib/publicationReadingState', () => ({ updatePublicationReadingState: m.updatePublicationReadingState }));

import { useWholeLibrary } from './useWholeLibrary';
import { useLibraryPaperWrites } from './useLibraryPaperWrites';
import { useLibraryDeletion } from './useLibraryDeletion';

const pub = (id: string, extra: Partial<Publication> = {}) => ({ id, title: id, reading_state: 'unread', important: false, ...extra }) as Publication;

beforeEach(() => {
  Object.values(m).forEach((fn) => { if (typeof fn === 'function') (fn as ReturnType<typeof vi.fn>).mockReset(); });
});

describe('useWholeLibrary', () => {
  it('loads once on first use, and again after an invalidate', async () => {
    m.fetchWholeLibrary.mockResolvedValue({ publications: [pub('a')] });
    const { result } = renderHook(() => useWholeLibrary());
    expect(result.current.library).toBeNull();
    await act(async () => { await Promise.all([result.current.ensure(), result.current.ensure()]); });
    expect(m.fetchWholeLibrary).toHaveBeenCalledTimes(1);
    expect(result.current.library?.publications).toHaveLength(1);
    act(() => result.current.invalidate());
    expect(result.current.library).toBeNull();
    await act(async () => { await result.current.ensure(); });
    expect(m.fetchWholeLibrary).toHaveBeenCalledTimes(2);
  });

  it('drops an answer that arrives after an invalidate, and reports a failed load', async () => {
    let resolve: (v: unknown) => void = () => {};
    m.fetchWholeLibrary.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    const { result } = renderHook(() => useWholeLibrary());
    let pending: Promise<unknown> = Promise.resolve();
    act(() => { pending = result.current.ensure(); });
    act(() => result.current.invalidate());
    await act(async () => { resolve({ publications: [pub('stale')] }); await pending; });
    expect(result.current.library).toBeNull();

    m.fetchWholeLibrary.mockRejectedValueOnce(new Error('down'));
    await act(async () => { expect(await result.current.ensure()).toBeNull(); });
    expect(m.handleError).toHaveBeenCalledWith(expect.any(Error), 'loading your library');
  });
});

describe('useLibraryPaperWrites', () => {
  // As the list says: 'lib' is a library paper, 'copy' a vault copy of 'orig'.
  const rowsMap = { lib: { vaultCopy: false, originalId: null }, copy: { vaultCopy: true, originalId: 'orig' } };
  const papers = () => ({ rowsMap, patchPaper: vi.fn(), setPaperTags: vi.fn(), setPaperPdf: vi.fn() });
  const setup = (loaded = papers(), onPapersChanged = vi.fn()) => ({
    loaded, onPapersChanged,
    ...renderHook(() => useLibraryPaperWrites({ userId: 'u1', papers: loaded, onPapersChanged })),
  });

  it("writes a library paper's fields to its record, a vault copy's to the copy", async () => {
    m.updatePublication.mockResolvedValue({ title: 'T1' });
    m.updateVaultPublication.mockResolvedValue({ title: 'T2' });
    const { result, loaded } = setup();
    await act(async () => { await result.current.paperWriter.fields(pub('lib'), { title: 'T1' }); });
    await act(async () => { await result.current.paperWriter.fields(pub('copy'), { title: 'T2' }); });
    expect(m.updatePublication).toHaveBeenCalledWith(expect.anything(), 'lib', { title: 'T1' });
    expect(m.updateVaultPublication).toHaveBeenCalledWith(expect.anything(), 'copy', expect.objectContaining({ title: 'T2', updated_by: 'u1' }));
    expect(loaded.patchPaper).toHaveBeenCalledWith('copy', { title: 'T2' });
  });

  it("writes tags and the Drive link through the paper's row, and says the library changed", async () => {
    const { result, loaded, onPapersChanged } = setup();
    await act(async () => { await result.current.paperWriter.tags(pub('copy'), ['t1']); });
    await act(async () => { await result.current.paperWriter.pdf(pub('copy'), 'https://drive/x'); });
    expect(m.replacePaperTags).toHaveBeenCalledWith(expect.anything(), { id: 'copy', vaultCopy: true }, ['t1']);
    expect(loaded.setPaperTags).toHaveBeenCalledWith('copy', ['t1']);
    expect(onPapersChanged).toHaveBeenCalled();
    expect(m.syncDrivePdfAsset).toHaveBeenCalledWith(expect.anything(), { userId: 'u1', publicationId: 'orig', storedPdfUrl: 'https://drive/x', originVaultPublicationId: 'copy' });
  });

  it('writes a sync to the row the list says the paper is', async () => {
    const { result } = setup();
    await act(async () => { await result.current.writeSyncPatch('lib', { year: 2020 }); });
    await act(async () => { await result.current.writeSyncPatch('copy', { year: 2021 }); });
    expect(m.updatePublication).toHaveBeenCalledWith(expect.anything(), 'lib', { year: 2020 });
    expect(m.updateVaultPublication).toHaveBeenCalledWith(expect.anything(), 'copy', { year: 2021 });
  });

  it('shows a reading state at once, writes it to the paper\'s row, and undoes it if the write fails', async () => {
    m.updatePublicationReadingState.mockResolvedValue({ error: { message: 'denied' } });
    const { result, loaded } = setup();
    await act(async () => { await result.current.updateReadingState(pub('copy'), { reading_state: 'read' }); });
    expect(m.updatePublicationReadingState).toHaveBeenCalledWith(expect.anything(), { id: 'copy', vaultCopy: true }, { reading_state: 'read' });
    expect(loaded.patchPaper).toHaveBeenNthCalledWith(1, 'copy', { reading_state: 'read' });
    expect(loaded.patchPaper).toHaveBeenNthCalledWith(2, 'copy', { reading_state: 'unread', important: false });
    expect(m.showToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'error_updating_paper', severity: 'error' }));
  });

  it("refuses a paper the list doesn't hold, instead of guessing its table", async () => {
    const { result, loaded } = setup();
    await expect(result.current.paperWriter.fields(pub('unknown'), { title: 'x' })).rejects.toThrow(/no longer in the list/);
    await act(async () => { await result.current.updateReadingState(pub('unknown'), { reading_state: 'read' }); });
    expect(m.updatePublicationReadingState).not.toHaveBeenCalled();
    expect(loaded.patchPaper).toHaveBeenLastCalledWith('unknown', { reading_state: 'unread', important: false });
    expect(m.updatePublication).not.toHaveBeenCalled();
  });
});

describe('useLibraryDeletion', () => {
  const papers = [pub('a'), pub('b'), pub('s')];
  const shared = { s: { vaultNames: ['Their vault'] } } as never;
  const options = (extra: Record<string, unknown> = {}) => ({
    userId: 'u1',
    vaults: [{ id: 'v1', name: 'Mine', user_id: 'u1' }],
    sharedVaultRoles: {},
    papers,
    copiesMap: { a: ['c-a'], b: ['c-b'] },
    sharedPublications: shared,
    deletePlanned: vi.fn(async () => ({ removedEntryIds: ['a'], deletedCopyIds: ['c-a'], failed: false })),
    onDeleted: vi.fn(),
    onReload: vi.fn(),
    ...extra,
  });

  it("asks about the papers it may delete, noting the shared ones it won't", async () => {
    m.fetchCopyLinks.mockResolvedValue([{ id: 'c-a', vault_id: 'v1', original_publication_id: 'a' }]);
    const { result } = renderHook(() => useLibraryDeletion(options()));
    act(() => result.current.ask([papers[0], papers[2]]));
    expect(m.showToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Shared paper not deleted', description: expect.stringContaining('Their vault') }));
    expect(result.current.pending.map((p) => p.id)).toEqual(['a']);
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(m.fetchCopyLinks).toHaveBeenCalledWith(expect.anything(), ['c-a']);
    expect(result.current.pendingVaults.map((v) => v.vault.id)).toEqual(['v1']);
  });

  it('opens nothing when every paper is shared, and closes on cancel', async () => {
    m.fetchCopyLinks.mockResolvedValue([]);
    const { result } = renderHook(() => useLibraryDeletion(options()));
    act(() => result.current.ask([papers[2]]));
    expect(result.current.pending).toEqual([]);
    act(() => result.current.ask([papers[1]]));
    act(() => result.current.cancel());
    expect(result.current.pending).toEqual([]);
    expect(result.current.ready).toBe(false);
  });

  it('deletes the plan, then reports what went and whether to reload', async () => {
    m.fetchCopyLinks.mockResolvedValue([{ id: 'c-a', vault_id: 'v1', original_publication_id: 'a' }]);
    const opts = options();
    const { result } = renderHook(() => useLibraryDeletion(opts));
    act(() => result.current.ask([papers[0]]));
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => { await result.current.confirm(new Set(['v1'])); });
    expect(opts.deletePlanned).toHaveBeenCalled();
    expect(opts.onDeleted).toHaveBeenCalledWith(['a']);
    expect(opts.onReload).not.toHaveBeenCalled();
    expect(result.current.pending).toEqual([]);
  });

  it("closes and reports when the papers' vaults can't be read", async () => {
    m.fetchCopyLinks.mockRejectedValue(new Error('down'));
    const { result } = renderHook(() => useLibraryDeletion(options()));
    act(() => result.current.ask([papers[0]]));
    await waitFor(() => expect(m.handleError).toHaveBeenCalledWith(expect.any(Error), "finding the papers' vaults"));
    expect(result.current.pending).toEqual([]);
  });
});
