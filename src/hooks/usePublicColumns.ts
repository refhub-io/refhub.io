import { useCallback, useState } from 'react';
import { DEFAULT_VISIBLE_COLUMNS, type VisibleColumns } from '@/components/publications/ViewSettings';
import { logger } from '@/lib/logger';

/**
 * The properties shown on public pages, kept apart from the ones a user picks for their own
 * library, with their own defaults. A visitor keeps no reading state or favorites on someone else's
 * papers, and on a vault's page every paper is in that vault, so those start off; anyone can turn
 * them on in the properties menu.
 */
export type PublicColumnsScope = 'vault' | 'topic';

export const PUBLIC_DEFAULT_COLUMNS: Record<PublicColumnsScope, VisibleColumns> = {
  vault: { ...DEFAULT_VISIBLE_COLUMNS, vault: false, reading_state: false, important: false },
  // A Codex topic lists papers from many vaults: which vault is useful there.
  topic: { ...DEFAULT_VISIBLE_COLUMNS, vault: true, reading_state: false, important: false },
};

const storageKey = (scope: PublicColumnsScope) => `refhub-public-columns-${scope}`;

/** The chosen properties for a kind of public page, saved in this browser. */
export function usePublicColumns(scope: PublicColumnsScope) {
  const defaults = PUBLIC_DEFAULT_COLUMNS[scope];
  const [visibleColumns, setState] = useState<VisibleColumns>(() => {
    try {
      const stored = localStorage.getItem(storageKey(scope));
      return stored ? { ...defaults, ...JSON.parse(stored) } : defaults;
    } catch {
      return defaults;
    }
  });
  const setVisibleColumns = useCallback((columns: VisibleColumns) => {
    setState(columns);
    try {
      localStorage.setItem(storageKey(scope), JSON.stringify(columns));
    } catch (error) {
      logger.error('usePublicColumns', 'Could not save the chosen properties:', error);
    }
  }, [scope]);
  return { visibleColumns, setVisibleColumns, defaults };
}

export type PublicColumns = ReturnType<typeof usePublicColumns>;
