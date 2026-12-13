import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { Publication } from '@/types/database';
import type { RelationshipSuggestion } from '@/lib/relationshipSuggestions';

const { lib, showToast } = vi.hoisted(() => ({
  lib: { fetchCitationGraph: vi.fn(), findRelationshipSuggestions: vi.fn(), buildSuggestionsFromCitationGraph: vi.fn() },
  showToast: vi.fn(),
}));
// The network-facing steps are faked; the dedup helpers are the real ones.
vi.mock('@/lib/relationshipSuggestions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/relationshipSuggestions')>()),
  ...lib,
}));
vi.mock('@/lib/toast', () => ({ showToast }));

import { useRelationshipSuggestions } from './useRelationshipSuggestions';

// Distinct titles: the dedup also matches papers by title.
const TITLES: Record<string, string> = { 'vp-1': 'Attention is all you need', 'vp-2': 'Deep residual learning', 'vp-3': 'Graph neural networks survey', 'vp-9': 'Brand new paper' };
const paper = (id: string, extra: Partial<Publication> = {}) => ({ id, title: TITLES[id], ...extra }) as Publication;
const vault = [paper('vp-1', { doi: '10.1/one' }), paper('vp-2'), paper('vp-3')];
const suggestion = (source: string, target: string): RelationshipSuggestion => ({
  sourcePublicationId: source, sourceTitle: source, targetPublicationId: target, targetTitle: target, discoveredVia: 'references',
});
type Options = Parameters<typeof useRelationshipSuggestions>[0];
const options = (extra: Partial<Options> = {}): Options => ({
  open: true, publication: vault[0], vaultPublications: vault, relations: [], addRelation: vi.fn(async () => true), newPaperDoi: null, ...extra,
});

beforeEach(() => {
  Object.values(lib).forEach((fn) => fn.mockReset());
  showToast.mockReset();
});

describe('useRelationshipSuggestions', () => {
  it('adds what a check finds, once each', async () => {
    lib.findRelationshipSuggestions.mockResolvedValue([suggestion('vp-1', 'vp-2')]);
    const { result } = renderHook(() => useRelationshipSuggestions(options()));
    await act(() => result.current.check());
    await act(() => result.current.check());
    expect(result.current.suggestions).toEqual([suggestion('vp-1', 'vp-2')]);
    expect(lib.findRelationshipSuggestions).toHaveBeenCalledWith({ id: 'vp-1', doi: '10.1/one', title: 'Attention is all you need' }, vault, []);
    expect(result.current.checking).toBe(false);
  });

  it("doesn't check outside a vault or without a DOI", async () => {
    const outside = renderHook(() => useRelationshipSuggestions(options({ vaultPublications: undefined })));
    await act(() => outside.result.current.check());
    const noDoi = renderHook(() => useRelationshipSuggestions(options({ publication: vault[1] })));
    await act(() => noDoi.result.current.check());
    expect(lib.findRelationshipSuggestions).not.toHaveBeenCalled();
  });

  it('says when a check fails', async () => {
    lib.findRelationshipSuggestions.mockRejectedValue(new Error('rate limited'));
    const { result } = renderHook(() => useRelationshipSuggestions(options()));
    await act(() => result.current.check());
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not check for relationships', severity: 'error' }));
    expect(result.current.checking).toBe(false);
  });

  it('approving adds the relation in the right direction and drops the suggestion; a failed add keeps it', async () => {
    lib.findRelationshipSuggestions.mockResolvedValue([suggestion('vp-1', 'vp-2'), suggestion('vp-3', 'vp-1')]);
    const addRelation = vi.fn(async (otherId: string) => otherId !== 'vp-3');
    const { result } = renderHook(() => useRelationshipSuggestions(options({ addRelation })));
    await act(() => result.current.check());

    await act(() => result.current.approve(suggestion('vp-1', 'vp-2')));
    await act(() => result.current.approve(suggestion('vp-3', 'vp-1')));

    expect(addRelation).toHaveBeenNthCalledWith(1, 'vp-2', 'cites', 'outgoing');
    expect(addRelation).toHaveBeenNthCalledWith(2, 'vp-3', 'cites', 'incoming');
    expect(result.current.suggestions).toEqual([suggestion('vp-3', 'vp-1')]);
    expect(result.current.approvingKey).toBeNull();
  });

  it('drops a suggestion once the paper has that relation', async () => {
    lib.findRelationshipSuggestions.mockResolvedValue([suggestion('vp-1', 'vp-2'), suggestion('vp-1', 'vp-3')]);
    const { result, rerender } = renderHook((props: Options) => useRelationshipSuggestions(props), { initialProps: options() });
    await act(() => result.current.check());
    const related = [{ ...vault[1], relation_id: 'r-1', relation_type: 'cites', relation_direction: 'outgoing' as const, created_at: '', user_id: 'u' }];
    rerender(options({ relations: related as Options['relations'] }));
    expect(result.current.suggestions).toEqual([suggestion('vp-1', 'vp-3')]);
  });

  it('dismisses one, clears all, and resets everything', async () => {
    lib.findRelationshipSuggestions.mockResolvedValue([suggestion('vp-1', 'vp-2'), suggestion('vp-1', 'vp-3')]);
    const { result } = renderHook(() => useRelationshipSuggestions(options()));
    await act(() => result.current.check());
    act(() => result.current.dismiss(suggestion('vp-1', 'vp-2')));
    expect(result.current.suggestions).toEqual([suggestion('vp-1', 'vp-3')]);
    act(() => result.current.clear());
    expect(result.current.suggestions).toEqual([]);
    await act(() => result.current.check());
    act(() => result.current.reset());
    expect(result.current.suggestions).toEqual([]);
  });

  it("fetches a new paper's citations when its DOI is typed, and matches them once it's saved", async () => {
    const graph = { references: [], citations: [] };
    lib.fetchCitationGraph.mockResolvedValue(graph);
    lib.buildSuggestionsFromCitationGraph.mockReturnValue([suggestion('vp-9', 'vp-2')]);
    const { result, rerender } = renderHook((props: Options) => useRelationshipSuggestions(props), {
      initialProps: options({ publication: null, newPaperDoi: '10.1/new' }),
    });
    await waitFor(() => expect(result.current.checking).toBe(false));
    rerender(options({ publication: null, newPaperDoi: ' 10.1/new ' }));
    expect(lib.fetchCitationGraph).toHaveBeenCalledTimes(1);
    expect(lib.fetchCitationGraph).toHaveBeenCalledWith('10.1/new');
    expect(lib.buildSuggestionsFromCitationGraph).not.toHaveBeenCalled();

    const saved = paper('vp-9');
    rerender(options({ publication: saved, newPaperDoi: '10.1/new' }));
    await waitFor(() => expect(result.current.suggestions).toEqual([suggestion('vp-9', 'vp-2')]));
    expect(lib.buildSuggestionsFromCitationGraph).toHaveBeenCalledWith({ id: 'vp-9', title: 'Brand new paper' }, graph, vault, []);
    rerender(options({ publication: { ...saved }, newPaperDoi: '10.1/new' }));
    expect(lib.buildSuggestionsFromCitationGraph).toHaveBeenCalledTimes(1);
  });

  it("doesn't fetch when a closed dialog leaves an old DOI in the form", async () => {
    // Closing clears the paper but not the form: that isn't a new paper being added.
    const { rerender } = renderHook((props: Options) => useRelationshipSuggestions(props), { initialProps: options({ newPaperDoi: '10.1/one' }) });
    rerender(options({ open: false, publication: null, newPaperDoi: '10.1/one' }));
    await act(async () => {});
    expect(lib.fetchCitationGraph).not.toHaveBeenCalled();
  });

  it("doesn't fetch early for a paper that already exists", () => {
    renderHook(() => useRelationshipSuggestions(options({ newPaperDoi: '10.1/one' })));
    expect(lib.fetchCitationGraph).not.toHaveBeenCalled();
  });
});
