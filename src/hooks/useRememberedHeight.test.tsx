import { describe, expect, it, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useRememberedHeight } from './useRememberedHeight';

beforeEach(() => localStorage.clear());

describe('useRememberedHeight', () => {
  it('gives the default height the first time, then the height it remembered', () => {
    const el = document.createElement('div');
    Object.defineProperty(el, 'offsetHeight', { value: 132 });
    const first = renderHook(({ ready }) => useRememberedHeight('rows:u1', ready, 96), { initialProps: { ready: false } });
    expect(first.result.current.height).toBe(96);
    first.result.current.ref(el);
    first.rerender({ ready: true });
    expect(localStorage.getItem('refhub_height:rows:u1')).toBe('132');
    const later = renderHook(() => useRememberedHeight('rows:u1', false, 96));
    expect(later.result.current.height).toBe(132);
  });

  it('keeps one key per user, and ignores a stored value that isn\'t a sane height', () => {
    localStorage.setItem('refhub_height:rows:u2', 'nonsense');
    expect(renderHook(() => useRememberedHeight('rows:u2', false, 96)).result.current.height).toBe(96);
    localStorage.setItem('refhub_height:rows:u3', '99999');
    expect(renderHook(() => useRememberedHeight('rows:u3', false, 96)).result.current.height).toBe(96);
  });

  it('says whether a height was remembered, so a first visit can hold back what would move', () => {
    expect(renderHook(() => useRememberedHeight('rows:u4', false, 96)).result.current.remembered).toBe(false);
    localStorage.setItem('refhub_height:rows:u4', '200');
    expect(renderHook(() => useRememberedHeight('rows:u4', false, 96)).result.current.remembered).toBe(true);
    localStorage.setItem('refhub_height:rows:u5', 'nonsense');
    expect(renderHook(() => useRememberedHeight('rows:u5', false, 96)).result.current.remembered).toBe(false);
  });
});
