import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { sidebarCollapsedKey, useSidebarCollapsed } from './useSidebarCollapsed';

beforeEach(() => localStorage.clear());

describe('useSidebarCollapsed', () => {
  it('folds and unfolds by name, and folding twice stays folded', () => {
    const { result } = renderHook(() => useSidebarCollapsed('u1'));
    act(() => result.current.set(true));
    act(() => result.current.set(true));
    expect(result.current.collapsed).toBe(true);
    expect(localStorage.getItem(sidebarCollapsedKey('u1'))).toBe('1');
    act(() => result.current.set(false));
    expect(result.current.collapsed).toBe(false);
  });

  it('starts open', () => {
    expect(renderHook(() => useSidebarCollapsed('u1')).result.current.collapsed).toBe(false);
  });

  it('reads the remembered choice on the first render, so the page never moves after it draws', () => {
    localStorage.setItem(sidebarCollapsedKey('u1'), '1');
    const renders: boolean[] = [];
    renderHook(() => { const s = useSidebarCollapsed('u1'); renders.push(s.collapsed); return s; });
    expect(renders[0]).toBe(true);
  });

  it('remembers a toggle, per person', () => {
    const { result } = renderHook(() => useSidebarCollapsed('u1'));
    act(() => result.current.toggle());
    expect(result.current.collapsed).toBe(true);
    expect(localStorage.getItem(sidebarCollapsedKey('u1'))).toBe('1');
    expect(renderHook(() => useSidebarCollapsed('u2')).result.current.collapsed).toBe(false);
    act(() => result.current.toggle());
    expect(localStorage.getItem(sidebarCollapsedKey('u1'))).toBe('0');
  });
});
