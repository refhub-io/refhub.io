import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

// get_codex_vaults over 50 vaults, 20 a page; get_codex_topics; and the vaults channel.
const calls: { fn: string; args: Record<string, unknown> }[] = [];
let onVaultChange: (() => void) | null = null;
const removeChannel = vi.fn();
const vault = (i: number) => ({ id: `v-${i}`, name: `Vault ${i}`, updated_at: `2026-01-${String(50 - i).padStart(2, '0')}` });

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === 'get_codex_vaults') {
        const total = args.p_search ? 3 : 50;
        const start = args.p_after_id ? Number(String(args.p_after_id).slice(2)) + 1 : 0;
        const end = Math.min(start + 20, total);
        const vaults = Array.from({ length: end - start }, (_, i) => vault(start + i));
        // A vault already shown comes back on the next page, as when one is updated meanwhile.
        if (start > 0) vaults.unshift(vault(start - 1));
        return Promise.resolve({ data: {
          vaults, total,
          next: end < total ? { updated_at: vaults.at(-1)!.updated_at, id: vaults.at(-1)!.id } : null,
          categories: start === 0 ? ['hci', 'vis'] : null,
        }, error: null });
      }
      if (fn === 'get_codex_topics') return Promise.resolve({ data: [{ topic: 'graphs', papers: 4 }], error: null });
      throw new Error(`unexpected ${fn}`);
    },
    channel: () => {
      const ch: Record<string, unknown> = {};
      ch.on = (_type: string, _opts: unknown, cb: () => void) => { onVaultChange = cb; return ch; };
      ch.subscribe = () => ch;
      return ch;
    },
    removeChannel: (...args: unknown[]) => removeChannel(...args),
  },
}));

import { useCodexTopicSuggestions, useCodexVaults } from './useCodexVaults';

describe('useCodexVaults (#265)', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    calls.length = 0;
    onVaultChange = null;
  });

  it('loads the first page with the total and categories, then more without repeating a card', async () => {
    const { result } = renderHook(() => useCodexVaults('', null), { wrapper });
    await waitFor(() => expect(result.current.vaults).toHaveLength(20));
    expect(result.current.loading).toBe(false);
    expect(result.current.total).toBe(50);
    expect(result.current.categories).toEqual(['hci', 'vis']);
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.vaults).toHaveLength(40));
    expect(new Set(result.current.vaults.map((v) => v.id)).size).toBe(40);
    expect(result.current.categories).toEqual(['hci', 'vis']);
  });

  it('a new search loads its own first page, keeping the old cards until it arrives', async () => {
    const { result, rerender } = renderHook(({ search }) => useCodexVaults(search, null), { wrapper, initialProps: { search: '' } });
    await waitFor(() => expect(result.current.vaults).toHaveLength(20));
    rerender({ search: 'graph' });
    expect(result.current.vaults).toHaveLength(20);
    expect(result.current.loading).toBe(false);
    await waitFor(() => expect(result.current.total).toBe(3));
    expect(result.current.vaults).toHaveLength(3);
    expect(calls.at(-1)?.args).toMatchObject({ p_search: 'graph', p_after_id: null });
  });

  it('a change to a vault reloads the pages shown, once, a second after the last change', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { result } = renderHook(() => useCodexVaults('', null), { wrapper });
      await waitFor(() => expect(result.current.vaults).toHaveLength(20));
      const before = calls.length;
      act(() => { onVaultChange?.(); onVaultChange?.(); });
      await act(async () => { await vi.advanceTimersByTimeAsync(500); });
      expect(calls.length).toBe(before);
      await act(async () => { await vi.advanceTimersByTimeAsync(600); });
      await waitFor(() => expect(calls.length).toBe(before + 1));
    } finally {
      vi.useRealTimers();
    }
  });

  it('closes its channel when unmounted', async () => {
    const { result, unmount } = renderHook(() => useCodexVaults('', null), { wrapper });
    await waitFor(() => expect(result.current.vaults).toHaveLength(20));
    unmount();
    expect(removeChannel).toHaveBeenCalled();
  });

  it('suggests topics for the search', async () => {
    const { result } = renderHook(() => useCodexTopicSuggestions('gra'), { wrapper });
    await waitFor(() => expect(result.current.topics).toEqual(['graphs']));
    expect(calls.find((c) => c.fn === 'get_codex_topics')?.args).toMatchObject({ p_query: 'gra' });
  });
});
