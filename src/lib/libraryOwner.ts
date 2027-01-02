import type { SupabaseClient } from '@supabase/supabase-js';
import type { PublicationFilter } from '@/types/filters';
import { fetchLibraryFilterCounts } from '@/lib/libraryPaging';

/**
 * the_library shows all papers, only yours, or only those shared with you. "Yours" is what the
 * researchers tab counts: your library papers and vault-only copies in vaults you own; "shared" is
 * the rest, papers in vaults shared with you. The database decides which is which (library_entries'
 * is_mine, read by the owner rule), so paging, totals, tag counts and select-all all follow it.
 */
export type LibraryOwner = 'all' | 'mine' | 'shared';
export const LIBRARY_OWNERS: LibraryOwner[] = ['all', 'mine', 'shared'];

const STORAGE_KEY = 'refhub_library_owner';
const ownerRule = (value: 'mine' | 'shared') => ({ field: 'owner' as const, operator: 'equals' as const, value });

/** The rules a choice adds to the library's queries: none for all. */
export function ownerRules(owner: LibraryOwner): PublicationFilter[] {
  return owner === 'all' ? [] : [{ id: 'library-owner', ...ownerRule(owner) }];
}

export function readLibraryOwner(): LibraryOwner {
  const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY);
  return (LIBRARY_OWNERS as string[]).includes(stored ?? '') ? (stored as LibraryOwner) : 'all';
}

export function storeLibraryOwner(owner: LibraryOwner) {
  localStorage.setItem(STORAGE_KEY, owner);
}

export interface LibraryOwnerCounts { mine: number; shared: number; all: number }

/** How many papers are yours and how many shared with you, in one call. An error is thrown, never taken for zero. */
export async function fetchLibraryOwnerCounts(supabase: SupabaseClient): Promise<LibraryOwnerCounts> {
  const { counts, any } = await fetchLibraryFilterCounts(supabase, [ownerRules('mine'), ownerRules('shared')]);
  const [mine = 0, shared = 0] = counts;
  return { mine, shared, all: any };
}
