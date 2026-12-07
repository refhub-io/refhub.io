// A Codex topic's papers a page at a time (#295), through the database functions in
// supabase/migrations/20261216000000_codex_topic_paging.sql. The server decides the matches as
// matchPublicationsForTopic() did in the browser: direct matches (a tag or keyword equal to the
// topic, or notes mentioning it) and the public papers related to them.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Publication, Vault } from '@/types/database';
import type { Json } from '@/integrations/supabase/types';
import { rawRowToPublication, type TopicMatchSignal, type VaultPopularity } from '@/lib/codexDiscovery';
import type { RawVaultPublicationRow } from '@/lib/publicationAggregate';
import { completeFilters, VAULT_PAGE_SIZE, type VaultCursor, type VaultQuery } from '@/lib/vaultPaging';

export interface CodexTopicSummary {
  directTotal: number;
  relatedTotal: number;
  newInLast30Days: number;
  /** Other topics the direct matches carry, most shared first. */
  relatedTopics: string[];
  /** Every matched paper's vault. */
  vaults: Vault[];
  popularity: Record<string, VaultPopularity>;
  /** Owners of the vaults with a direct match, by user id. */
  curatorsByOwnerId: Record<string, { display_name: string | null; username: string | null }>;
}

export async function fetchCodexTopicSummary(supabase: SupabaseClient, topic: string): Promise<CodexTopicSummary> {
  const { data, error } = await supabase.rpc('get_codex_topic_summary', { p_topic: topic });
  if (error) throw error;
  const raw = data as unknown as {
    direct_total: number; related_total: number; new_in_30_days: number; related_topics: string[];
    vaults: Vault[]; popularity: Record<string, VaultPopularity>;
    curators: Record<string, { display_name: string | null; username: string | null }>;
  };
  return {
    directTotal: raw.direct_total ?? 0,
    relatedTotal: raw.related_total ?? 0,
    newInLast30Days: raw.new_in_30_days ?? 0,
    relatedTopics: raw.related_topics ?? [],
    vaults: raw.vaults ?? [],
    popularity: raw.popularity ?? {},
    curatorsByOwnerId: raw.curators ?? {},
  };
}

export interface CodexTopicPage {
  papers: Publication[];
  /** Paper id to why it matched, its vault id, and (direct matches) how many related papers match through it. */
  signals: Record<string, TopicMatchSignal[]>;
  vaultIds: Record<string, string>;
  citations: Record<string, number>;
  total: number;
  nextCursor: VaultCursor | null;
}

/** One page of a topic's direct matches (`direct`), or of the papers related to them. */
export async function fetchCodexTopicPage(
  supabase: SupabaseClient,
  topic: string,
  direct: boolean,
  query: VaultQuery,
  after: VaultCursor | null = null,
  limit = VAULT_PAGE_SIZE,
): Promise<CodexTopicPage> {
  const { data, error } = await supabase.rpc('list_codex_topic_papers', {
    p_topic: topic,
    p_direct: direct,
    p_query: query.search.trim() || null,
    p_filters: completeFilters(query.filters) as unknown as Json,
    p_sort: query.sortBy,
    p_direction: query.sortDirection,
    p_after: after as unknown as Json,
    p_limit: limit,
  });
  if (error) throw error;
  const raw = data as unknown as {
    papers: RawVaultPublicationRow[]; signals: Record<string, TopicMatchSignal[]>; vaults: Record<string, string>;
    citations: Record<string, number>; total: number; next_cursor: VaultCursor | null;
  };
  return {
    papers: (raw.papers ?? []).map(rawRowToPublication),
    signals: raw.signals ?? {},
    vaultIds: raw.vaults ?? {},
    citations: raw.citations ?? {},
    total: raw.total ?? 0,
    nextCursor: raw.next_cursor ?? null,
  };
}
