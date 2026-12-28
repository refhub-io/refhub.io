import type { TablesInsert, TablesUpdate } from '@/integrations/supabase/types';
import type { Publication, Vault } from '@/types/database';

// What a write may send to a table: the app's objects carry more than the table has (a paper's
// vault-copy fields, a vault's forked_from_id), and PostgREST refuses a column that doesn't exist.
// id, created_at and updated_at are the database's; user_id is set here, never taken from the object.
type Own = 'id' | 'created_at' | 'updated_at' | 'user_id';

const PUBLICATION_COLUMNS = [
  'abstract', 'authors', 'bibtex_key', 'booktitle', 'chapter', 'doi', 'edition', 'editor', 'eid',
  'howpublished', 'important', 'institution', 'isbn', 'issn', 'issue', 'journal', 'keywords', 'notes',
  'number', 'organization', 'pages', 'pdf_url', 'publication_type', 'publisher', 'reading_state',
  'school', 'series', 'title', 'type', 'url', 'volume', 'year',
] as const satisfies readonly Exclude<keyof TablesInsert<'publications'>, Own>[];

const VAULT_COLUMNS = [
  'abstract', 'archived_at', 'bibbi_allowed', 'category', 'color', 'description', 'name', 'public_slug', 'visibility',
] as const satisfies readonly Exclude<keyof TablesInsert<'vaults'>, Own>[];

// Every column is listed: a column added to the schema fails the build here until it is.
type Missing<T, L extends readonly string[]> = Exclude<Exclude<keyof T, Own>, L[number]>;
const allPublicationColumns: Missing<TablesInsert<'publications'>, typeof PUBLICATION_COLUMNS> extends never ? true : never = true;
const allVaultColumns: Missing<TablesInsert<'vaults'>, typeof VAULT_COLUMNS> extends never ? true : never = true;
void allPublicationColumns; void allVaultColumns;

function pick<K extends string>(source: Record<string, unknown>, keys: readonly K[]) {
  return Object.fromEntries(keys.filter((k) => source[k] !== undefined).map((k) => [k, source[k]])) as Partial<Record<K, unknown>>;
}

/** A paper as the publications table takes it, owned by userId. */
export function publicationInsert(paper: Partial<Publication>, userId: string): TablesInsert<'publications'> {
  return { ...pick(paper, PUBLICATION_COLUMNS), authors: paper.authors ?? [], user_id: userId } as TablesInsert<'publications'>;
}

/** A vault's editable fields as the vaults table takes them (create adds user_id). */
export function vaultWrite(vault: Partial<Vault>): TablesUpdate<'vaults'> {
  return pick(vault, VAULT_COLUMNS) as TablesUpdate<'vaults'>;
}
