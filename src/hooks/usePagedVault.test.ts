import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// list_vault_papers over 250 papers in pages; the cursor is the index of the next paper.
const calls: { fn: string; args: Record<string, unknown> }[] = [];
const paper = (i: number) => ({ id: `vp-${i}`, title: `Paper ${i}`, authors: [], created_at: '2026-01-01', updated_at: '2026-01-01' });
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      const answer = (() => {
        if (fn === 'list_vault_papers') {
          const start = (args.p_after as { id: string } | null) ? Number((args.p_after as { id: string }).id) : 0;
          const limit = Number(args.p_limit ?? 100);
          const total = args.p_query ? 10 : 250;
          const end = Math.min(start + limit, total);
          return { papers: Array.from({ length: end - start }, (_, i) => paper(start + i)), tag_links: [], relation_counts: {}, pdf_assets: [], total, next_cursor: end < total ? { k: null, id: String(end) } : null };
        }
        if (fn === 'vault_tag_counts') return { 't-1': 3 };
        if (fn === 'relations_for_papers') return [];
        throw new Error(`unexpected ${fn}`);
      })();
      const result = Promise.resolve({ data: answer, error: null });
      const chain: Record<string, unknown> = { then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => result.then(ok, bad) };
      chain.order = () => chain; chain.range = () => chain;
      return chain;
    },
  },
}));

import { usePagedVault } from './usePagedVault';

/** The whole vault lives in the React Query cache (#265): each test gets its own. */
function freshQueryClient() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
}

describe('usePagedVault (#295)', () => {
  beforeEach(() => { calls.length = 0; });

  it('loads the first page and the tag counts for the vault', async () => {
    const { result } = renderHook(() => usePagedVault('vault-1'), { wrapper: freshQueryClient() });
    await waitFor(() => expect(result.current.papers).toHaveLength(100));
    expect(result.current.total).toBe(250);
    expect(result.current.source.hasMore).toBe(true);
    await waitFor(() => expect(result.current.tagCounts).toEqual({ 't-1': 3 }));
  });

  it('a new query starts over from its first page', async () => {
    const { result } = renderHook(() => usePagedVault('vault-1'), { wrapper: freshQueryClient() });
    await waitFor(() => expect(result.current.papers).toHaveLength(100));
    act(() => result.current.source.onQueryChange({ search: 'graph', filters: [], sortBy: 'title', sortDirection: 'asc' }));
    await waitFor(() => expect(result.current.total).toBe(10));
    expect(result.current.papers).toHaveLength(10);
    expect(calls.at(-1)?.args).toMatchObject({ p_query: 'graph', p_sort: 'title', p_after: null });
  });

  it('select all loads every remaining page', async () => {
    const { result } = renderHook(() => usePagedVault('vault-1'), { wrapper: freshQueryClient() });
    await waitFor(() => expect(result.current.papers).toHaveLength(100));
    await act(async () => { await result.current.source.loadAll(); });
    expect(result.current.papers).toHaveLength(250);
    expect(new Set(result.current.papers.map((p) => p.id)).size).toBe(250);
    expect(result.current.source.hasMore).toBe(false);
  });

  it('loads the whole vault once, when asked', async () => {
    const { result } = renderHook(() => usePagedVault('vault-1'), { wrapper: freshQueryClient() });
    await waitFor(() => expect(result.current.papers).toHaveLength(100));
    expect(result.current.whole).toBeNull();
    await act(async () => { await Promise.all([result.current.ensureWholeVault(), result.current.ensureWholeVault()]); });
    // React Query tells its observers on its next tick, after the load resolves.
    await waitFor(() => expect(result.current.whole?.publications).toHaveLength(250));
    expect(calls.filter((c) => c.fn === 'relations_for_papers')).toHaveLength(1);
  });
});
