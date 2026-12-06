import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const calls: unknown[] = [];
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (fn: string, args: { p_filter_sets: unknown[][] }) => {
      calls.push({ fn, args });
      return Promise.resolve({ data: { counts: args.p_filter_sets.map((set) => 10 - set.length), any: 10 }, error: null });
    },
  },
}));

import { useLibraryFilterCounts } from './useLibraryFilterCounts';
import type { PublicationFilter } from '@/types/filters';

const rule = (value: string) => ({ id: value, field: 'title', operator: 'contains', value }) as PublicationFilter;

describe('useLibraryFilterCounts (#295)', () => {
  beforeEach(() => { vi.useFakeTimers(); calls.length = 0; });
  afterEach(() => { vi.useRealTimers(); });

  it('asks once typing stops, and leaves out half-written rules', async () => {
    const { result, rerender } = renderHook(({ sets }) => useLibraryFilterCounts(sets), { initialProps: { sets: [[rule('g')]] as PublicationFilter[][] | null } });
    expect(result.current).toBeNull();
    rerender({ sets: [[rule('gr')]] });
    rerender({ sets: [[rule('graph'), rule('')]] });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({ fn: 'library_filter_counts', args: { p_filter_sets: [[rule('graph')]] } });
    expect(result.current).toEqual({ counts: [9], any: 10 });
  });

  it('counts nothing for null, and drops stale counts when the rules change', async () => {
    const { result, rerender } = renderHook(({ sets }) => useLibraryFilterCounts(sets), { initialProps: { sets: null as PublicationFilter[][] | null } });
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(calls).toHaveLength(0);
    rerender({ sets: [[]] });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(result.current).toEqual({ counts: [10], any: 10 });
    rerender({ sets: [[rule('x')]] });
    expect(result.current).toBeNull();
  });
});
