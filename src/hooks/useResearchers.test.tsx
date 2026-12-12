import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

// get_researchers over 45 researchers, 20 a page by offset.
const calls: Record<string, unknown>[] = [];
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (_fn: string, args: Record<string, unknown>) => {
      calls.push(args);
      const total = args.p_search ? 2 : 45;
      const start = Number(args.p_offset ?? 0);
      const researchers = Array.from({ length: Math.max(0, Math.min(20, total - start)) }, (_, i) => ({ user_id: `u-${start + i}` }));
      return Promise.resolve({ data: { researchers, total }, error: null });
    },
  },
}));

import { useResearchers } from './useResearchers';

describe('useResearchers (#265)', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    calls.length = 0;
  });

  it('pages by offset until every researcher is loaded', async () => {
    const { result } = renderHook(() => useResearchers('', 'joined', true), { wrapper });
    await waitFor(() => expect(result.current.researchers).toHaveLength(20));
    expect(result.current.total).toBe(45);
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.researchers).toHaveLength(40));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.researchers).toHaveLength(45));
    const before = calls.length;
    act(() => result.current.loadMore());
    expect(calls.length).toBe(before);
    expect(calls.map((c) => c.p_offset)).toEqual([0, 20, 40]);
  });

  it('asks for nothing while signed out', async () => {
    const { result } = renderHook(() => useResearchers('', 'joined', false), { wrapper });
    expect(result.current.loading).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('a new search or sort starts over', async () => {
    const { result, rerender } = renderHook(({ search, sort }) => useResearchers(search, sort, true), {
      wrapper, initialProps: { search: '', sort: 'joined' as const },
    });
    await waitFor(() => expect(result.current.researchers).toHaveLength(20));
    rerender({ search: 'ann', sort: 'joined' });
    await waitFor(() => expect(result.current.total).toBe(2));
    expect(calls.at(-1)).toMatchObject({ p_search: 'ann', p_offset: 0 });
  });
});
