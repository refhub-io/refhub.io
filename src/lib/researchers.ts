import type { SupabaseClient } from '@supabase/supabase-js';
import type { Profile } from '@/types/database';
import { fromJson } from '@/lib/json';

/** A researcher's card in the directory: their public profile and how much they've collected. */
export interface ResearcherCardData extends Profile {
  vault_count: number;
  public_vault_count: number;
  publication_count: number;
}

export type ResearcherSort = 'joined' | 'name' | 'publications' | 'vaults';

export interface ResearchersPage {
  researchers: ResearcherCardData[];
  /** Every researcher matching the search, not just this page's. */
  total: number;
}

export const RESEARCHERS_PAGE_SIZE = 36;

/** One page of the directory (supabase/migrations/20261128240000_researchers_page.sql). */
export async function fetchResearchersPage(
  supabase: SupabaseClient,
  query: { search?: string; sort?: ResearcherSort; limit?: number; offset?: number } = {},
): Promise<ResearchersPage> {
  const { data, error } = await supabase.rpc('get_researchers', {
    p_search: query.search || null,
    p_sort: query.sort ?? 'joined',
    p_limit: query.limit ?? RESEARCHERS_PAGE_SIZE,
    p_offset: query.offset ?? 0,
  });
  if (error) throw error;
  return fromJson<ResearchersPage>(data);
}
