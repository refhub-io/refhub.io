import type { SupabaseClient } from '@supabase/supabase-js';
import type { Publication, PublicationRelation, PublicationTag, Tag, Vault, VaultShare } from '@/types/database';
import type { LibraryRows } from './library';
import type { RawVaultPublicationRow } from './publicationAggregate';

type StoredPdfRow = LibraryRows['pdf_assets'][number];

/** One vault's content, as get_vault_content() returns it (supabase/migrations/20261128140000_get_vault_content.sql). */
export interface VaultContentRows {
  /** null when the caller can't read the vault; its papers, shares and links are then empty too. */
  vault: Vault | null;
  vault_publications: (RawVaultPublicationRow & { updated_by: string | null })[];
  /** The vault's tags, then the caller's personal ones. */
  tags: Tag[];
  vault_shares: VaultShare[];
  publication_tags: PublicationTag[];
  publication_relations: PublicationRelation[];
  pdf_assets: StoredPdfRow[];
}

/**
 * Everything the vault page shows, in one round trip: the vault row, its papers, the tags they can
 * carry, its shares, and the papers' tag links, relations and stored PDFs. Row-level security
 * applies, so a vault the caller can't read comes back with `vault: null`.
 */
export async function fetchVaultContentRows(supabase: SupabaseClient, vaultId: string): Promise<VaultContentRows> {
  const { data, error } = await supabase.rpc('get_vault_content', { p_vault_id: vaultId });
  if (error) throw error;
  return data as unknown as VaultContentRows;
}

/** Each vault paper's stored PDF: its own copy's, or else its canonical paper's. */
export function buildPdfAssetsMap(publications: Publication[], assets: StoredPdfRow[]): Record<string, string | null> {
  const canonical = new Map<string, string | null>();
  for (const asset of assets) {
    if (!asset.vault_publication_id && asset.publication_id) {
      canonical.set(asset.publication_id, asset.stored_pdf_url ?? null);
    }
  }
  const map: Record<string, string | null> = {};
  for (const publication of publications) {
    map[publication.id] = publication.original_publication_id
      ? canonical.get(publication.original_publication_id) ?? null
      : null;
  }
  for (const asset of assets) {
    if (asset.vault_publication_id) map[asset.vault_publication_id] = asset.stored_pdf_url ?? null;
  }
  return map;
}

/**
 * The tagging a public vault's page shows: the links on the vault's own papers, the tags those
 * links use, and those tags' parents, up to the top level. get_vault_content() also returns a
 * signed-in visitor's personal tags and the owner's links on their canonical papers, which don't
 * belong on the public page. The parents do: without them, a vault whose papers carry only nested
 * tags had no top-level tags, so the analytics treemap (and tag nesting) had nothing to start from.
 */
export function publicVaultTagging(
  content: Pick<VaultContentRows, 'publication_tags' | 'tags'>,
  vaultPublicationIds: Iterable<string>,
): { publicationTags: PublicationTag[]; tags: Tag[] } {
  const ids = new Set(vaultPublicationIds);
  const publicationTags = content.publication_tags.filter(
    (link) => link.vault_publication_id != null && ids.has(link.vault_publication_id),
  );
  const byId = new Map(content.tags.map((tag) => [tag.id, tag]));
  const kept = new Set<string>();
  for (const link of publicationTags) {
    // The tag and its ancestors; `kept` also stops a parent cycle.
    for (let tag = byId.get(link.tag_id); tag && !kept.has(tag.id); tag = tag.parent_id ? byId.get(tag.parent_id) : undefined) {
      kept.add(tag.id);
    }
  }
  return { publicationTags, tags: content.tags.filter((tag) => kept.has(tag.id)) };
}
