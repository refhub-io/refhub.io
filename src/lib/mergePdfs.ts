import { supabase } from '@/integrations/supabase/client';
import { getValidHttpUrl } from '@/lib/safeUrl';

/**
 * The stored pdf of each side of a merge, as id → url: vault copies (`vault`) or library papers
 * (`library`). Stored ones only. An error is thrown, never taken for "no pdfs".
 */
export async function loadStoredPdfs(ids: string[], scope: 'vault' | 'library'): Promise<Record<string, string>> {
  const column = scope === 'vault' ? 'vault_publication_id' : 'publication_id';
  const { data, error } = await supabase
    .from('publication_pdf_assets')
    .select('vault_publication_id, publication_id, stored_pdf_url')
    .in(column, ids)
    .eq('status', 'stored');
  if (error) throw new Error(error.message);
  const out: Record<string, string> = {};
  for (const row of data ?? []) {
    const id = scope === 'vault' ? row.vault_publication_id : row.publication_id;
    const url = getValidHttpUrl(row.stored_pdf_url);
    if (id && url && !out[id]) out[id] = url;
  }
  return out;
}

/**
 * The kept side's stored pdf once the merge is done: the merged-away side's carries over when the kept
 * side has none; when both have one, the picked side's (the kept side's without a pick). Undefined when
 * neither has one.
 */
export function pdfAfterMerge(urls: Record<string, string>, survivorId: string, loserId: string, pickedId: string | undefined): string | undefined {
  const kept = urls[survivorId];
  const gone = urls[loserId];
  if (kept && gone) return pickedId === loserId ? gone : kept;
  return kept ?? gone;
}
