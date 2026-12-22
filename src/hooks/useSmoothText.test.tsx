import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSmoothText } from './useSmoothText';

const motion = (reduce: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q.includes('reduce'), media: q, addEventListener: () => {}, removeEventListener: () => {} }));

beforeEach(() => { vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] }); motion(false); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('useSmoothText', () => {
  it('reveals a burst of text gradually instead of all at once', () => {
    const { result, rerender } = renderHook(({ text }) => useSmoothText(text), { initialProps: { text: '' } });
    rerender({ text: 'x'.repeat(600) });
    act(() => { vi.advanceTimersByTime(50); });
    const early = result.current.length;
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(600);
    act(() => { vi.advanceTimersByTime(100); });
    expect(result.current.length).toBeGreaterThan(early);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(result.current).toBe('x'.repeat(600));
  });

  it('keeps a steady pace for small chunks, never stalling', () => {
    const { result, rerender } = renderHook(({ text }) => useSmoothText(text), { initialProps: { text: '' } });
    let text = '';
    for (let i = 0; i < 10; i += 1) {
      text += 'abcde';
      rerender({ text });
      act(() => { vi.advanceTimersByTime(40); });
    }
    act(() => { vi.advanceTimersByTime(2000); });
    expect(result.current).toBe(text);
  });

  it('starts over when the text is replaced by a shorter one', () => {
    const { result, rerender } = renderHook(({ text }) => useSmoothText(text), { initialProps: { text: 'hello there' } });
    act(() => { vi.advanceTimersByTime(2000); });
    rerender({ text: 'hi' });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(result.current).toBe('hi');
  });

  it('shows everything at once when the user prefers less motion', () => {
    motion(true);
    const { result, rerender } = renderHook(({ text }) => useSmoothText(text), { initialProps: { text: '' } });
    rerender({ text: 'x'.repeat(600) });
    expect(result.current).toBe('x'.repeat(600));
  });
});
