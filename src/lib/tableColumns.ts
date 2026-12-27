// The papers table's column widths. The table is virtualized (only the rows on screen are
// mounted), so it can't let the browser size columns from their content: the widths would follow
// whichever rows happen to be mounted and jump while scrolling. Each column has a fixed width
// instead, which the user can change by dragging its header's edge (useColumnWidths keeps it).
import type { VisibleColumns } from '@/components/publications/ViewSettings';

export type TableColumnKey = keyof VisibleColumns;

export const MAX_COLUMN_WIDTH = 800;
/** The select box and the actions menu: fixed, not resizable. */
export const SELECT_COLUMN_WIDTH = 40;
export const ACTIONS_COLUMN_WIDTH = 56;

export const COLUMN_WIDTHS: Record<TableColumnKey, { initial: number; min: number }> = {
  title: { initial: 320, min: 160 },
  authors: { initial: 200, min: 96 },
  year: { initial: 76, min: 64 },
  journal: { initial: 180, min: 80 },
  tags: { initial: 220, min: 80 },
  vault: { initial: 180, min: 80 },
  type: { initial: 112, min: 80 },
  reading_state: { initial: 132, min: 112 },
  important: { initial: 56, min: 48 },
  relations: { initial: 68, min: 56 },
  doi: { initial: 68, min: 56 },
  pdf: { initial: 96, min: 72 },
  notes: { initial: 68, min: 56 },
  abstract: { initial: 320, min: 120 },
};

/** The table's column order, as its header lists them. */
export const COLUMN_ORDER: TableColumnKey[] = [
  'title', 'authors', 'year', 'journal', 'tags', 'vault', 'type', 'reading_state',
  'important', 'relations', 'doi', 'pdf', 'notes', 'abstract',
];

export function clampColumnWidth(key: TableColumnKey, width: number): number {
  return Math.min(MAX_COLUMN_WIDTH, Math.max(COLUMN_WIDTHS[key].min, Math.round(width)));
}

export type ColumnWidth = { key: TableColumnKey | 'select' | 'actions'; width: number };

/**
 * The widths of the table's columns, left to right: the select box, the visible columns (a stored
 * width if there is a usable one, else the default), then the actions. When they add up to less
 * than `available` (the table area's width), the title takes the rest, so the table still fills it.
 */
export function tableColumnWidths(visible: VisibleColumns, stored: Partial<Record<string, number>>, available: number): ColumnWidth[] {
  const cols: ColumnWidth[] = [{ key: 'select', width: SELECT_COLUMN_WIDTH }];
  for (const key of COLUMN_ORDER) {
    if (!visible[key]) continue;
    const saved = stored[key];
    cols.push({ key, width: typeof saved === 'number' && Number.isFinite(saved) ? clampColumnWidth(key, saved) : COLUMN_WIDTHS[key].initial });
  }
  cols.push({ key: 'actions', width: ACTIONS_COLUMN_WIDTH });
  const slack = available - cols.reduce((sum, c) => sum + c.width, 0);
  const title = cols.find((c) => c.key === 'title');
  if (slack > 0 && title) title.width += slack;
  return cols;
}
