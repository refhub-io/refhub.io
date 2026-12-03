import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useLoadingPhases } from './useLoadingPhases';
import type { LoadingPhase } from '@/components/ui/loading';

const PHASES: LoadingPhase[] = [
  { id: 'a', label: 'a', status: 'loading' },
  { id: 'b', label: 'b', status: 'pending' },
  { id: 'c', label: 'c', status: 'pending' },
];
const statuses = (phases: LoadingPhase[]) => phases.map(p => p.status);

describe('useLoadingPhases', () => {
  it('starts the next pending phase when one completes', () => {
    const { result } = renderHook(() => useLoadingPhases(PHASES));
    act(() => result.current.updatePhase('a', 'complete'));
    expect(statuses(result.current.phases)).toEqual(['complete', 'loading', 'pending']);
  });

  it('starts the first pending phase even when a later one completes first', () => {
    const { result } = renderHook(() => useLoadingPhases(PHASES));
    act(() => result.current.updatePhase('c', 'complete'));
    expect(statuses(result.current.phases)).toEqual(['loading', 'loading', 'complete']);
  });

  it('starts nothing for a status other than complete', () => {
    const { result } = renderHook(() => useLoadingPhases(PHASES));
    act(() => result.current.updatePhase('a', 'error'));
    expect(statuses(result.current.phases)).toEqual(['error', 'pending', 'pending']);
  });

  it('keeps updatePhase stable across renders', () => {
    const { result, rerender } = renderHook(() => useLoadingPhases(PHASES));
    const first = result.current.updatePhase;
    act(() => result.current.updatePhase('a', 'complete'));
    rerender();
    expect(result.current.updatePhase).toBe(first);
  });
});
