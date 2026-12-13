import type { SupabaseClient } from '@supabase/supabase-js';

export interface PaperRow {
  /** Whether the id is a vault copy's (vault_publications) rather than a library paper's (publications). */
  vaultCopy: boolean;
  /** For a vault copy, the library paper behind it, if there is one. */
  originalId: string | null;
}

/**
 * Gives a paper exactly these tags, adding and removing links as needed. A vault copy's links
 * name it in vault_publication_id, a library paper's in publication_id.
 */
export async function replacePaperTags(
  supabase: SupabaseClient,
  paper: { id: string; vaultCopy: boolean },
  tagIds: string[],
): Promise<void> {
  const column = paper.vaultCopy ? 'vault_publication_id' : 'publication_id';
  const { data: existing, error: fetchError } = await supabase
    .from('publication_tags')
    .select('tag_id')
    .eq(column, paper.id);
  if (fetchError) throw fetchError;

  const existingIds = (existing ?? []).map((row: { tag_id: string }) => row.tag_id);
  const toRemove = existingIds.filter((id) => !tagIds.includes(id));
  const toAdd = tagIds.filter((id) => !existingIds.includes(id));

  if (toRemove.length > 0) {
    const { error } = await supabase.from('publication_tags').delete().eq(column, paper.id).in('tag_id', toRemove);
    if (error) throw error;
  }
  if (toAdd.length > 0) {
    const { error } = await supabase.from('publication_tags').insert(toAdd.map((tagId) => ({
      publication_id: paper.vaultCopy ? null : paper.id,
      vault_publication_id: paper.vaultCopy ? paper.id : null,
      tag_id: tagId,
    })));
    if (error) throw error;
  }
}
