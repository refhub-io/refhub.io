import { beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { PUBLIC_DEFAULT_COLUMNS, usePublicColumns } from './usePublicColumns';

describe('usePublicColumns', () => {
  beforeEach(() => localStorage.clear());

  it('starts from the public defaults: no vault, reading state or favorite on a vault page; vault on a topic page', () => {
    const vault = renderHook(() => usePublicColumns('vault')).result.current.visibleColumns;
    expect([vault.vault, vault.reading_state, vault.important, vault.title, vault.tags]).toEqual([false, false, false, true, true]);
    const topic = renderHook(() => usePublicColumns('topic')).result.current.visibleColumns;
    expect([topic.vault, topic.reading_state, topic.important]).toEqual([true, false, false]);
  });

  it("keeps a visitor's choice, apart from the settings of their own views", () => {
    localStorage.setItem('refhub-view-settings', JSON.stringify({ visibleColumns: { reading_state: true } }));
    const { result } = renderHook(() => usePublicColumns('vault'));
    act(() => result.current.setVisibleColumns({ ...PUBLIC_DEFAULT_COLUMNS.vault, reading_state: true }));
    expect(renderHook(() => usePublicColumns('vault')).result.current.visibleColumns.reading_state).toBe(true);
    expect(renderHook(() => usePublicColumns('topic')).result.current.visibleColumns.reading_state).toBe(false);
    expect(JSON.parse(localStorage.getItem('refhub-view-settings')!)).toEqual({ visibleColumns: { reading_state: true } });
  });
});
