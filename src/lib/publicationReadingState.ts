import type { SupabaseClient } from '@supabase/supabase-js';
import type { Publication } from '@/types/database';

type ReadingStatePatch = Partial<Pick<Publication, 'reading_state' | 'important'>>;

/**
 * Updates reading_state/important on the paper's own row: a vault copy's in vault_publications, a
 * library paper's in publications. Never touches BIBLIOGRAPHIC_FIELDS, so no canonical/sibling
 * fan-out applies here.
 */
export async function updatePublicationReadingState(
  supabase: SupabaseClient,
  paper: { id: string; vaultCopy: boolean },
  patch: ReadingStatePatch,
): Promise<{ error: Error | null }> {
  const table = paper.vaultCopy ? 'vault_publications' : 'publications';
  const { error } = await supabase.from(table).update(patch).eq('id', paper.id);
  return { error: error ? new Error(error.message) : null };
}
