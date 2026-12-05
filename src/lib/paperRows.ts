import type { SupabaseClient } from '@supabase/supabase-js';

export interface PaperRow {
  /** Whether the id is a vault copy's (vault_publications) rather than a library paper's (publications). */
  vaultCopy: boolean;
  /** For a vault copy, the library paper behind it, if there is one. */
  originalId: string | null;
}

/**
 * Which table a paper id belongs to. The library lists a paper whose own record the user can't
 * read, and a vault copy without one, under the copy's id. Throws when the lookup fails, rather
 * than guessing the library table.
 */
export async function findPaperRow(supabase: SupabaseClient, id: string): Promise<PaperRow> {
  const { data, error } = await supabase
    .from('vault_publications')
    .select('id, original_publication_id')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data
    ? { vaultCopy: true, originalId: (data as { original_publication_id: string | null }).original_publication_id }
    : { vaultCopy: false, originalId: null };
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
