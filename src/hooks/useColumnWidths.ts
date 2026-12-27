// The papers table's column widths the user chose, kept in this browser. Every table and the
// view settings menu share them (useSyncExternalStore), so resetting in the menu shows at once.
import { useCallback, useSyncExternalStore } from 'react';
import { logger } from '@/lib/logger';
import { COLUMN_WIDTHS, clampColumnWidth, type TableColumnKey } from '@/lib/tableColumns';

export const COLUMN_WIDTHS_STORAGE_KEY = 'refhub-column-widths';

export type StoredColumnWidths = Partial<Record<TableColumnKey, number>>;

const EMPTY: StoredColumnWidths = {};
const listeners = new Set<() => void>();
let lastRaw: string | null | undefined;
let lastWidths: StoredColumnWidths = EMPTY;

function parse(raw: string | null): StoredColumnWidths {
  if (!raw) return EMPTY;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return EMPTY;
    const widths: StoredColumnWidths = {};
    for (const [key, width] of Object.entries(value)) {
      if (key in COLUMN_WIDTHS && typeof width === 'number' && Number.isFinite(width)) {
        widths[key as TableColumnKey] = clampColumnWidth(key as TableColumnKey, width);
      }
    }
    return widths;
  } catch {
    return EMPTY;
  }
}

function read(): StoredColumnWidths {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(COLUMN_WIDTHS_STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (raw !== lastRaw) {
    lastRaw = raw;
    lastWidths = parse(raw);
  }
  return lastWidths;
}

function write(widths: StoredColumnWidths) {
  try {
    if (Object.keys(widths).length === 0) localStorage.removeItem(COLUMN_WIDTHS_STORAGE_KEY);
    else localStorage.setItem(COLUMN_WIDTHS_STORAGE_KEY, JSON.stringify(widths));
  } catch (error) {
    logger.error('useColumnWidths', 'Error saving column widths to localStorage:', error);
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useColumnWidths() {
  const widths = useSyncExternalStore(subscribe, read, () => EMPTY);
  const setWidth = useCallback((key: TableColumnKey, width: number) => {
    write({ ...read(), [key]: clampColumnWidth(key, width) });
  }, []);
  const resetWidth = useCallback((key: TableColumnKey) => {
    const next = { ...read() };
    delete next[key];
    write(next);
  }, []);
  const resetAll = useCallback(() => write({}), []);
  return { widths, setWidth, resetWidth, resetAll };
}
