import type { SupabaseClient } from '@supabase/supabase-js';

export interface PaperRow {
  /** Whether the id is a vault copy's (vault_publications) rather than a library paper's (publications). */
  vaultCopy: boolean;
  /** For a vault copy, the library paper behind it, if there is one. */
  originalId: string | null;
}

/**
 * Gives a paper exactly these tags, in one transaction (set_paper_tags): a vault copy by its
 * vault_publications id, a library paper by its publications id.
 */
export async function replacePaperTags(
  supabase: SupabaseClient,
  paper: { id: string; vaultCopy: boolean },
  tagIds: string[],
): Promise<void> {
  const { error } = await supabase.rpc('set_paper_tags', paper.vaultCopy
    ? { p_vault_publication_id: paper.id, p_tag_ids: tagIds }
    : { p_publication_id: paper.id, p_tag_ids: tagIds });
  if (error) throw error;
}
