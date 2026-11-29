import { useSyncExternalStore } from 'react';

/** Columns per breakpoint, by viewport width like Tailwind's: base, md (768px), lg (1024px) and xl (1280px). A breakpoint left out keeps the one below it. */
export interface GridColumns {
  base: number;
  md?: number;
  lg?: number;
  xl?: number;
}

export const DEFAULT_GRID_COLUMNS: GridColumns = { base: 1, md: 2, xl: 3 };
const MD = '(min-width: 768px)';
const LG = '(min-width: 1024px)';
const XL = '(min-width: 1280px)';

function subscribeToBreakpoints(onChange: () => void): () => void {
  const queries = [window.matchMedia(MD), window.matchMedia(LG), window.matchMedia(XL)];
  queries.forEach((q) => q.addEventListener?.('change', onChange));
  return () => queries.forEach((q) => q.removeEventListener?.('change', onChange));
}

/** How many columns the grid has at the current viewport width. */
export function useColumnCount(columns: GridColumns = DEFAULT_GRID_COLUMNS): number {
  return useSyncExternalStore(
    subscribeToBreakpoints,
    () => {
      const md = columns.md ?? columns.base;
      const lg = columns.lg ?? md;
      const xl = columns.xl ?? lg;
      if (window.matchMedia(XL).matches) return xl;
      if (window.matchMedia(LG).matches) return lg;
      return window.matchMedia(MD).matches ? md : columns.base;
    },
    () => columns.base,
  );
}

export function chunkIntoRows<T>(items: T[], columnCount: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += columnCount) rows.push(items.slice(i, i + columnCount));
  return rows;
}
