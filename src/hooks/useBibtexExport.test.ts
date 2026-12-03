import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useBibtexExport } from './useBibtexExport';
import type { Publication } from '@/types/database';

const pub = (id: string) => ({ id, title: id }) as Publication;

describe('useBibtexExport', () => {
  it('opens the dialog with the given papers', () => {
    const { result } = renderHook(() => useBibtexExport());
    act(() => result.current.openExport([pub('a'), pub('b')]));
    expect(result.current.isOpen).toBe(true);
    expect(result.current.publications.map(p => p.id)).toEqual(['a', 'b']);
  });

  it('stays closed for no papers', () => {
    const { result } = renderHook(() => useBibtexExport());
    act(() => result.current.openExport([]));
    expect(result.current.isOpen).toBe(false);
    expect(result.current.publications).toEqual([]);
  });

  it('closes through setIsOpen', () => {
    const { result } = renderHook(() => useBibtexExport());
    act(() => result.current.openExport([pub('a')]));
    act(() => result.current.setIsOpen(false));
    expect(result.current.isOpen).toBe(false);
  });
});
