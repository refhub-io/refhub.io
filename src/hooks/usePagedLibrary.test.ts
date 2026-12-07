import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

// list_library_papers over 250 entries in pages; the cursor is the index of the next entry. Every
// third entry is a vault copy standing in for a library paper the user can't read.
const calls: { fn: string; args: Record<string, unknown> }[] = [];
const pdfQueries: string[] = [];
const entry = (i: number) => (i % 3 === 0
  ? { id: `vp-${i}`, is_library_record: false, created_by: 'owner', title: `Paper ${i}`, authors: null, original_publication_id: `lib-${i}`, reading_state: null, important: null, created_at: '2026-01-01', updated_at: '2026-01-01' }
  : { id: `p-${i}`, is_library_record: true, user_id: 'me', title: `Paper ${i}`, authors: ['A'], reading_state: 'read', important: false, created_at: '2026-01-01', updated_at: '2026-01-01' });

const mockHandleError = vi.fn();
vi.mock('@/lib/toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/toast')>()),
  handleError: (...args: unknown[]) => { mockHandleError(...args); return ''; },
}));
let failNextList = false;

vi.mock('@/integrations/supabase/client', () => {
  const answer = (data: unknown) => Promise.resolve({ data, error: null });
  return {
    supabase: {
      rpc: (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args });
        if (fn === 'list_library_papers') {
          if (failNextList) { failNextList = false; return Promise.resolve({ data: null, error: { message: 'boom' } }); }
          const start = (args.p_after as { id: string } | null) ? Number((args.p_after as { id: string }).id) : 0;
          const limit = Number(args.p_limit ?? 100);
          const total = args.p_query ? 10 : 250;
          const end = Math.min(start + limit, total);
          const papers = Array.from({ length: end - start }, (_, i) => entry(start + i));
          return answer({
            papers,
            tags: Object.fromEntries(papers.map((p) => [p.id, ['t-1']])),
            vaults: Object.fromEntries(papers.map((p) => [p.id, ['v-1']])),
            copies: Object.fromEntries(papers.map((p) => [p.id, p.is_library_record ? [] : [p.id, `vp-other-${p.id}`]])),
            relation_counts: { [papers[0]?.id ?? 'none']: 2 },
            total,
            next_cursor: end < total ? { k: null, id: String(end) } : null,
          });
        }
        if (fn === 'library_tag_counts') return answer({ 't-1': 250 });
        if (fn === 'relations_for_papers') return answer([{ id: 'r-1' }, { id: 'r-2' }, { id: 'r-2' }]);
        throw new Error(`unexpected ${fn}`);
      },
      from: (table: string) => {
        if (table !== 'publication_pdf_assets') throw new Error(`unexpected ${table}`);
        const chain: Record<string, unknown> = {};
        chain.select = () => chain; chain.eq = () => chain; chain.order = () => chain;
        chain.or = (filter: string) => { pdfQueries.push(filter); return chain; };
        chain.range = () => {
          return answer([
            { publication_id: 'p-1', vault_publication_id: null, stored_pdf_url: 'https://drive/p-1' },
            { publication_id: 'lib-0', vault_publication_id: 'vp-0', stored_pdf_url: 'https://drive/vp-0' },
          ]);
        };
        return chain;
      },
    },
  };
});

import { usePagedLibrary } from './usePagedLibrary';
import type { PublicationFilter } from '@/types/filters';

describe('usePagedLibrary (#295)', () => {
  beforeEach(() => { calls.length = 0; pdfQueries.length = 0; });

  it('loads the first page with its maps, and the tag counts', async () => {
    const { result } = renderHook(() => usePagedLibrary('me'));
    await waitFor(() => expect(result.current.papers).toHaveLength(100));
    expect(result.current.loaded).toBe(true);
    expect(result.current.total).toBe(250);
    expect(result.current.source.hasMore).toBe(true);
    expect(result.current.tagsMap['p-1']).toEqual(['t-1']);
    expect(result.current.vaultsMap['vp-0']).toEqual(['v-1']);
    expect(result.current.relationCounts['vp-0']).toBe(2);
    await waitFor(() => expect(result.current.tagCounts).toEqual({ 't-1': 250 }));
  });

  it('shapes a stand-in as buildAllPublications does, and keeps a library paper as it is', async () => {
    const { result } = renderHook(() => usePagedLibrary('me'));
    await waitFor(() => expect(result.current.papers).toHaveLength(100));
    const standIn = result.current.papers.find((p) => p.id === 'vp-0')!;
    expect(standIn).toMatchObject({ user_id: 'owner', authors: [], reading_state: 'unread', important: false, original_publication_id: 'lib-0' });
    expect(standIn).not.toHaveProperty('is_library_record');
    const own = result.current.papers.find((p) => p.id === 'p-1')!;
    expect(own).toMatchObject({ user_id: 'me', authors: ['A'], reading_state: 'read' });
    expect(own).not.toHaveProperty('is_library_record');
  });

  it("reads the page's Drive PDFs, a copy's under the copy's id", async () => {
    const { result } = renderHook(() => usePagedLibrary('me'));
    await waitFor(() => expect(result.current.papers).toHaveLength(100));
    expect(result.current.pdfAssetsMap).toEqual({ 'p-1': 'https://drive/p-1', 'vp-0': 'https://drive/vp-0' });
    // 100 ids in two requests of 50: each lists them twice, and a long URL is refused (HTTP 414).
    expect(pdfQueries).toHaveLength(2);
    expect(pdfQueries[0]).toContain('vault_publication_id.in.(vp-0,p-1,');
    expect(pdfQueries[0].split(',').length).toBeLessThan(110);
  });

  it('a new query starts over from its first page', async () => {
    const { result } = renderHook(() => usePagedLibrary('me'));
    await waitFor(() => expect(result.current.papers).toHaveLength(100));
    act(() => result.current.source.onQueryChange({ search: 'graph', filters: [], sortBy: 'title', sortDirection: 'asc' }));
    await waitFor(() => expect(result.current.total).toBe(10));
    expect(result.current.papers).toHaveLength(10);
    expect(calls.filter((c) => c.fn === 'list_library_papers').at(-1)?.args).toMatchObject({ p_query: 'graph', p_sort: 'title', p_after: null });
  });

  it('select all loads every remaining page, once each', async () => {
    const { result } = renderHook(() => usePagedLibrary('me'));
    await waitFor(() => expect(result.current.papers).toHaveLength(100));
    await act(async () => { await result.current.source.loadAll(); });
    expect(result.current.papers).toHaveLength(250);
    expect(new Set(result.current.papers.map((p) => p.id)).size).toBe(250);
    expect(result.current.source.hasMore).toBe(false);
  });

  it('keeps loaded entries in step with edits, deletions and relation changes', async () => {
    const { result } = renderHook(() => usePagedLibrary('me'));
    await waitFor(() => expect(result.current.papers).toHaveLength(100));
    act(() => result.current.patchPaper('p-1', { title: 'Renamed' }));
    expect(result.current.papers.find((p) => p.id === 'p-1')?.title).toBe('Renamed');
    act(() => result.current.setPaperTags('p-1', ['t-2']));
    expect(result.current.tagsMap['p-1']).toEqual(['t-2']);
    act(() => result.current.removeEntries(['p-1', 'p-2', 'not-loaded']));
    expect(result.current.papers.some((p) => p.id === 'p-1')).toBe(false);
    expect(result.current.total).toBe(248);
    await act(async () => { await result.current.refreshRelationCount('vp-0'); });
    expect(calls.filter((c) => c.fn === 'relations_for_papers').at(-1)?.args).toEqual({ p_publication_ids: ['vp-0', 'vp-other-vp-0'] });
    expect(result.current.relationCounts['vp-0']).toBe(2);
  });

  it("puts a smart collection's rules before the list's own filters, everywhere, and starts over when they change", async () => {
    const rule = (value: string) => ({ id: value, field: 'title', operator: 'contains', value }) as PublicationFilter;
    const { result, rerender } = renderHook(({ rules }) => usePagedLibrary('me', undefined, rules), { initialProps: { rules: [rule('paper')] } });
    await waitFor(() => expect(result.current.papers).toHaveLength(100));
    const lists = () => calls.filter((c) => c.fn === 'list_library_papers');
    expect(lists().at(-1)?.args.p_filters).toEqual([rule('paper')]);
    expect(calls.find((c) => c.fn === 'library_tag_counts')?.args).toEqual({ p_filters: [rule('paper')] });
    act(() => result.current.source.onQueryChange({ search: '', filters: [rule('graph')], sortBy: 'created', sortDirection: 'desc' }));
    await waitFor(() => expect(lists().at(-1)?.args.p_filters).toEqual([rule('paper'), rule('graph')]));
    await act(async () => { await result.current.source.loadAll(); });
    expect(lists().at(-1)?.args.p_filters).toEqual([rule('paper'), rule('graph')]);
    // The same rules in a new array: nothing reloads. New rules: the first page again.
    const before = lists().length;
    rerender({ rules: [rule('paper')] });
    expect(lists().length).toBe(before);
    rerender({ rules: [rule('survey')] });
    await waitFor(() => expect(lists().at(-1)?.args).toMatchObject({ p_filters: [rule('survey'), rule('graph')], p_after: null }));
  });

  it('shows an error when a page fails to load, and still counts as loaded', async () => {
    mockHandleError.mockReset();
    failNextList = true;
    const { result } = renderHook(() => usePagedLibrary('me'));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    // Not silent (no third argument): the user sees why the list is empty.
    expect(mockHandleError).toHaveBeenCalledWith({ message: 'boom' }, 'loading your papers');
    expect(result.current.papers).toHaveLength(0);
  });

  it('loads nothing without a user', () => {
    const { result } = renderHook(() => usePagedLibrary(null));
    expect(result.current.papers).toHaveLength(0);
    expect(calls).toHaveLength(0);
  });
});
