import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

// list_codex_topic_papers over 230 direct matches in pages; the cursor is the index of the next one.
const calls: Record<string, unknown>[] = [];
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) => {
      if (fn !== 'list_codex_topic_papers') throw new Error(`unexpected ${fn}`);
      calls.push(args);
      const start = args.p_after ? Number((args.p_after as { id: string }).id) : 0;
      const total = args.p_query ? 3 : 230;
      const end = Math.min(start + Number(args.p_limit), total);
      const papers = Array.from({ length: end - start }, (_, i) => ({ id: `vp-${start + i}`, created_by: 'owner', title: `Paper ${start + i}`, authors: ['A'], created_at: '', updated_at: '' }));
      return Promise.resolve({
        data: {
          papers,
          signals: Object.fromEntries(papers.map((p) => [p.id, [{ type: 'tag', value: 'Topic' }]])),
          vaults: Object.fromEntries(papers.map((p) => [p.id, 'vault-1'])),
          citations: Object.fromEntries(papers.map((p) => [p.id, 2])),
          total,
          next_cursor: end < total ? { k: null, id: String(end) } : null,
        },
        error: null,
      });
    },
  },
}));

import { usePagedCodexTopic } from './usePagedCodexTopic';

describe('usePagedCodexTopic (#295)', () => {
  beforeEach(() => { calls.length = 0; });

  it("loads the topic's first page, shaped as the page shows papers, with why each matched", async () => {
    const { result } = renderHook(() => usePagedCodexTopic('graph layout', true));
    await waitFor(() => expect(result.current.papers).toHaveLength(100));
    expect(calls[0]).toMatchObject({ p_topic: 'graph layout', p_direct: true, p_limit: 100, p_after: null });
    expect(result.current.papers[0]).toMatchObject({ id: 'vp-0', user_id: 'owner', reading_state: 'unread', important: false });
    expect(result.current.signals['vp-0']).toEqual([{ type: 'tag', value: 'Topic' }]);
    expect(result.current.vaultIds['vp-0']).toBe('vault-1');
    expect(result.current.citations['vp-0']).toBe(2);
    expect(result.current.source.total).toBe(230);
  });

  it('asks for the related papers when not direct, and nothing without a topic', async () => {
    const { result: none } = renderHook(() => usePagedCodexTopic(null, false));
    expect(none.current.papers).toHaveLength(0);
    expect(calls).toHaveLength(0);
    renderHook(() => usePagedCodexTopic('graph layout', false));
    await waitFor(() => expect(calls[0]).toMatchObject({ p_direct: false }));
  });

  it('starts over on a new search, and select all loads every page once', async () => {
    const { result } = renderHook(() => usePagedCodexTopic('graph layout', true));
    await waitFor(() => expect(result.current.papers).toHaveLength(100));
    await act(async () => { await result.current.source.loadAll(); });
    expect(result.current.papers).toHaveLength(230);
    expect(new Set(result.current.papers.map((p) => p.id)).size).toBe(230);
    act(() => result.current.source.onQueryChange({ search: 'gamma', filters: [], sortBy: 'title', sortDirection: 'asc' }));
    await waitFor(() => expect(result.current.total).toBe(3));
    expect(calls.at(-1)).toMatchObject({ p_query: 'gamma', p_sort: 'title', p_after: null });
  });
});
