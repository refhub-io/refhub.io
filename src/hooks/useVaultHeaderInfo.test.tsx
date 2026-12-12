import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Vault } from '@/types/database';

// Counts per vault, owner names per user, and what each vault was forked from.
const favorites: Record<string, number> = { 'v-1': 3, 'v-2': 0 };
const forks: Record<string, number> = { 'v-1': 2, 'v-2': 5 };
const profileLookups: string[] = [];
let releaseV2: () => void = () => {};

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const filters: Record<string, string> = {};
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = (col: string, val: string) => {
        filters[col] = val;
        if (table === 'vault_favorites') return Promise.resolve({ count: favorites[val] });
        if (table === 'vault_forks') {
          const answer = { count: forks[val] };
          return val === 'v-2' ? new Promise((r) => { releaseV2 = () => r(answer); }) : Promise.resolve(answer);
        }
        return chain;
      };
      chain.maybeSingle = () => {
        profileLookups.push(filters.user_id);
        return Promise.resolve({ data: { display_name: `Owner ${filters.user_id}`, username: null } });
      };
      return chain;
    },
  },
}));
vi.mock('@/lib/vaultFork', () => ({
  getVaultForkInfo: (id: string) => Promise.resolve(id === 'v-1' ? { forkedFrom: { id: 'orig', name: 'Original', public_slug: null, owner: null } } : { forkedFrom: null }),
}));

import { useVaultHeaderInfo } from './useVaultHeaderInfo';

const vault = (id: string, userId?: string) => ({ id, user_id: userId } as Vault);

describe('useVaultHeaderInfo (#266)', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    profileLookups.length = 0;
  });

  it('loads the counts, the owner and the fork source', async () => {
    const { result } = renderHook(() => useVaultHeaderInfo(vault('v-1', 'u-1')), { wrapper });
    await waitFor(() => expect(result.current.favoritesCount).toBe(3));
    expect(result.current.forkCount).toBe(2);
    expect(result.current.owner?.display_name).toBe('Owner u-1');
    expect(result.current.forkInfo?.forkedFrom?.name).toBe('Original');
  });

  it('adjusts the favorite count without asking again, never below zero', async () => {
    const { result } = renderHook(() => useVaultHeaderInfo(vault('v-1', 'u-1')), { wrapper });
    await waitFor(() => expect(result.current.favoritesCount).toBe(3));
    act(() => result.current.adjustFavorites(1));
    // React Query tells observers about setQueryData a tick later.
    await waitFor(() => expect(result.current.favoritesCount).toBe(4));
    act(() => { for (let i = 0; i < 6; i++) result.current.adjustFavorites(-1); });
    await waitFor(() => expect(result.current.favoritesCount).toBe(0));
  });

  it("doesn't look up an owner the vault doesn't name", async () => {
    const { result } = renderHook(() => useVaultHeaderInfo(vault('v-1')), { wrapper });
    await waitFor(() => expect(result.current.favoritesCount).toBe(3));
    expect(result.current.owner).toBeNull();
    expect(profileLookups).toEqual([]);
  });

  it("starts another vault from nothing, not the last one's numbers", async () => {
    const { result, rerender } = renderHook(({ v }) => useVaultHeaderInfo(v), { wrapper, initialProps: { v: vault('v-1', 'u-1') } });
    await waitFor(() => expect(result.current.forkCount).toBe(2));
    rerender({ v: vault('v-2', 'u-2') });
    expect(result.current.forkCount).toBe(0);
    expect(result.current.owner).toBeNull();
    act(() => releaseV2());
    await waitFor(() => expect(result.current.forkCount).toBe(5));
  });

  it('asks for nothing without a vault', () => {
    const { result } = renderHook(() => useVaultHeaderInfo(null), { wrapper });
    expect(result.current).toMatchObject({ favoritesCount: 0, forkCount: 0, owner: null, forkInfo: null });
  });
});
