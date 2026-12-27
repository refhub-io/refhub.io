import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { COLUMN_WIDTHS, MAX_COLUMN_WIDTH } from '@/lib/tableColumns';
import { COLUMN_WIDTHS_STORAGE_KEY, useColumnWidths } from './useColumnWidths';

describe('useColumnWidths', () => {
  beforeEach(() => localStorage.clear());

  it('starts with no stored widths', () => {
    const { result } = renderHook(() => useColumnWidths());
    expect(result.current.widths).toEqual({});
  });

  it('stores a width in this browser, kept within the column limits', () => {
    const { result } = renderHook(() => useColumnWidths());
    act(() => result.current.setWidth('tags', 260));
    act(() => result.current.setWidth('year', 9999));
    expect(result.current.widths).toEqual({ tags: 260, year: MAX_COLUMN_WIDTH });
    expect(JSON.parse(localStorage.getItem(COLUMN_WIDTHS_STORAGE_KEY)!)).toEqual({ tags: 260, year: MAX_COLUMN_WIDTH });
  });

  it('keeps every table and the settings menu in step', () => {
    const table = renderHook(() => useColumnWidths());
    const menu = renderHook(() => useColumnWidths());
    act(() => table.result.current.setWidth('tags', 260));
    expect(menu.result.current.widths.tags).toBe(260);
    act(() => menu.result.current.resetAll());
    expect(table.result.current.widths).toEqual({});
    expect(localStorage.getItem(COLUMN_WIDTHS_STORAGE_KEY)).toBeNull();
  });

  it('resets one column back to its default', () => {
    const { result } = renderHook(() => useColumnWidths());
    act(() => result.current.setWidth('tags', 260));
    act(() => result.current.setWidth('title', 400));
    act(() => result.current.resetWidth('tags'));
    expect(result.current.widths).toEqual({ title: 400 });
  });

  it('ignores stored widths it cannot read', () => {
    localStorage.setItem(COLUMN_WIDTHS_STORAGE_KEY, '{not json');
    const { result } = renderHook(() => useColumnWidths());
    expect(result.current.widths).toEqual({});
    localStorage.setItem(COLUMN_WIDTHS_STORAGE_KEY, JSON.stringify({ tags: 'wide', nope: 300, year: 10 }));
    const again = renderHook(() => useColumnWidths());
    expect(again.result.current.widths).toEqual({ year: COLUMN_WIDTHS.year.min });
  });
});
