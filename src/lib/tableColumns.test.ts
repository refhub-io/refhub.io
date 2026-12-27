import { describe, expect, it } from 'vitest';
import { DEFAULT_VISIBLE_COLUMNS, type VisibleColumns } from '@/components/publications/ViewSettings';
import { COLUMN_WIDTHS, MAX_COLUMN_WIDTH, clampColumnWidth, tableColumnWidths } from './tableColumns';

const allColumns = Object.keys(DEFAULT_VISIBLE_COLUMNS) as (keyof VisibleColumns)[];
const only = (...keys: (keyof VisibleColumns)[]): VisibleColumns =>
  Object.fromEntries(allColumns.map((key) => [key, keys.includes(key)])) as unknown as VisibleColumns;

describe('column widths', () => {
  it('gives every column a default no narrower than its minimum', () => {
    for (const key of allColumns) {
      expect(COLUMN_WIDTHS[key].initial).toBeGreaterThanOrEqual(COLUMN_WIDTHS[key].min);
    }
  });

  it('keeps a width between the column minimum and the maximum, in whole pixels', () => {
    expect(clampColumnWidth('tags', 10)).toBe(COLUMN_WIDTHS.tags.min);
    expect(clampColumnWidth('tags', 5000)).toBe(MAX_COLUMN_WIDTH);
    expect(clampColumnWidth('tags', 211.6)).toBe(212);
  });

  it('lays out the select box, the visible columns in order, then the actions', () => {
    const cols = tableColumnWidths(only('title', 'year', 'tags'), {}, 0);
    expect(cols.map((c) => c.key)).toEqual(['select', 'title', 'year', 'tags', 'actions']);
    expect(cols.find((c) => c.key === 'tags')?.width).toBe(COLUMN_WIDTHS.tags.initial);
  });

  it('uses a stored width over the default, and ignores stored values that are not numbers', () => {
    const stored = { tags: 320, year: 'wide', title: Number.NaN } as unknown as Record<string, number>;
    const cols = tableColumnWidths(only('title', 'year', 'tags'), stored, 0);
    expect(cols.find((c) => c.key === 'tags')?.width).toBe(320);
    expect(cols.find((c) => c.key === 'year')?.width).toBe(COLUMN_WIDTHS.year.initial);
    expect(cols.find((c) => c.key === 'title')?.width).toBe(COLUMN_WIDTHS.title.initial);
  });

  it('gives the title any room left over, so a few columns still fill the table', () => {
    const narrow = tableColumnWidths(only('title', 'year'), {}, 0);
    const total = narrow.reduce((sum, c) => sum + c.width, 0);
    const wide = tableColumnWidths(only('title', 'year'), {}, total + 300);
    expect(wide.find((c) => c.key === 'title')?.width).toBe(COLUMN_WIDTHS.title.initial + 300);
    expect(wide.find((c) => c.key === 'year')?.width).toBe(COLUMN_WIDTHS.year.initial);
  });
});
