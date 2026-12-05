import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { Publication } from '@/types/database';

vi.mock('@/lib/toast', () => ({ showToast: vi.fn() }));
const fetchMetadata = vi.fn();
// Only the network call and the error text are stubbed; publicationSync uses the module's helpers.
vi.mock('@/lib/semanticScholar', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/semanticScholar')>()),
  fetchSemanticScholarMetadataByDoi: (doi: string) => fetchMetadata(doi),
  formatSemanticScholarErrorMessage: (error: unknown) => `formatted: ${(error as Error).message}`,
}));

import { usePublicationSync, SYNC_COOLDOWN_SECONDS } from './usePublicationSync';
import { showToast } from '@/lib/toast';

const paper = (over: Partial<Publication> = {}) =>
  ({ id: 'p1', title: 'Attention', authors: ['Vaswani'], year: 2017, doi: '10.1/x', publication_type: 'article', ...over }) as Publication;
const toasts = () => vi.mocked(showToast).mock.calls.map(([t]) => `${t.severity}: ${t.title}`);

function setup(opts: { writePatch?: (id: string, patch: Partial<Publication>) => Promise<void>; canEdit?: boolean } = {}) {
  const writePatch = vi.fn(opts.writePatch ?? (async () => {}));
  const onApplied = vi.fn();
  const hook = renderHook(() => usePublicationSync({ writePatch, onApplied, canEdit: opts.canEdit }));
  return { ...hook, writePatch, onApplied };
}

beforeEach(() => {
  vi.mocked(showToast).mockClear();
  fetchMetadata.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('usePublicationSync: checking', () => {
  it('asks for a DOI without calling Semantic Scholar', async () => {
    const { result } = setup();
    await act(() => result.current.checkSync(paper({ doi: null })));
    expect(fetchMetadata).not.toHaveBeenCalled();
    expect(toasts()).toEqual(['error: Add a DOI before syncing']);
  });

  it('opens the preview with the differing fields, and counts them', async () => {
    fetchMetadata.mockResolvedValue({ title: 'Attention Is All You Need', authors: ['Vaswani'], year: 2017 });
    const { result } = setup();
    await act(() => result.current.checkSync(paper()));
    expect(result.current.dialogProps.open).toBe(true);
    expect(result.current.dialogProps.diffs.map((d) => d.field)).toEqual(['title']);
    expect(result.current.syncDiffCounts).toEqual({ p1: 1 });
    expect(toasts()).toEqual(['info: 1 Semantic Scholar update found']);
    expect(result.current.syncLoadingIds.size).toBe(0);
  });

  it('says a matching paper is up to date, and opens nothing', async () => {
    fetchMetadata.mockResolvedValue({ title: 'Attention', authors: ['Vaswani'], year: 2017 });
    const { result } = setup();
    await act(() => result.current.checkSync(paper()));
    expect(result.current.dialogProps.open).toBe(false);
    expect(toasts()).toEqual(['info: Paper is up to date']);
  });

  it('warns when Semantic Scholar has no match, and reports a failed lookup', async () => {
    fetchMetadata.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('rate limited'));
    const { result } = setup();
    await act(() => result.current.checkSync(paper({ id: 'a' })));
    await act(() => result.current.checkSync(paper({ id: 'b' })));
    expect(toasts()).toEqual(['warning: No Semantic Scholar match found', 'error: Semantic Scholar sync failed']);
    expect(vi.mocked(showToast).mock.calls[1][0].description).toBe('formatted: rate limited');
  });

  it('ignores a second check of the same paper during its cooldown, which counts down to nothing', async () => {
    vi.useFakeTimers();
    fetchMetadata.mockResolvedValue(null);
    const { result } = setup();
    await act(() => result.current.checkSync(paper()));
    expect(result.current.syncCooldowns).toEqual({ p1: SYNC_COOLDOWN_SECONDS });
    await act(() => result.current.checkSync(paper()));
    expect(fetchMetadata).toHaveBeenCalledTimes(1);
    for (let i = 0; i < SYNC_COOLDOWN_SECONDS; i++) await act(async () => { vi.advanceTimersByTime(1000); });
    expect(result.current.syncCooldowns).toEqual({});
    await act(() => result.current.checkSync(paper()));
    expect(fetchMetadata).toHaveBeenCalledTimes(2);
  });
});

describe('usePublicationSync: applying', () => {
  async function previewed(opts: Parameters<typeof setup>[0] = {}) {
    fetchMetadata.mockResolvedValue({ title: 'Attention Is All You Need', authors: ['Vaswani'], year: 2018 });
    const hook = setup(opts);
    await act(() => hook.result.current.checkSync(paper()));
    vi.mocked(showToast).mockClear();
    return hook;
  }

  it('writes the chosen fields, closes the preview and tells the page', async () => {
    const { result, writePatch, onApplied } = await previewed();
    const chosen = result.current.dialogProps.diffs.filter((d) => d.field === 'year');
    await act(() => result.current.dialogProps.onApply(chosen));
    expect(writePatch).toHaveBeenCalledWith('p1', { year: 2018 });
    expect(onApplied).toHaveBeenCalledWith('p1', { year: 2018 });
    expect(result.current.dialogProps.open).toBe(false);
    expect(result.current.syncDiffCounts).toEqual({ p1: 0 });
    expect(vi.mocked(showToast).mock.calls[0][0]).toMatchObject({ title: 'Semantic Scholar updates applied', source: null });
  });

  it('keeps the preview open and reports a failed write', async () => {
    const { result, onApplied } = await previewed({ writePatch: async () => { throw new Error('permission denied'); } });
    await act(() => result.current.dialogProps.onApply(result.current.dialogProps.diffs));
    expect(result.current.dialogProps.open).toBe(true);
    expect(onApplied).not.toHaveBeenCalled();
    expect(vi.mocked(showToast).mock.calls[0][0]).toMatchObject({ title: 'Could not apply Semantic Scholar updates', description: 'permission denied' });
  });

  it('writes nothing without edit rights or without a chosen field', async () => {
    const viewer = await previewed({ canEdit: false });
    await act(() => viewer.result.current.dialogProps.onApply(viewer.result.current.dialogProps.diffs));
    expect(viewer.writePatch).not.toHaveBeenCalled();
    const editor = await previewed();
    await act(() => editor.result.current.dialogProps.onApply([]));
    expect(editor.writePatch).not.toHaveBeenCalled();
  });

  it('closes the preview through onOpenChange', async () => {
    const { result } = await previewed();
    act(() => result.current.dialogProps.onOpenChange(false));
    expect(result.current.dialogProps.open).toBe(false);
  });
});
