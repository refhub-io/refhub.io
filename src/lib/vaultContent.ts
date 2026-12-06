import type { Publication, PublicationTag, Tag } from '@/types/database';

/** A stored Drive PDF, as the paging functions return them. */
type StoredPdfRow = { publication_id: string | null; vault_publication_id: string | null; stored_pdf_url: string | null };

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
 * links use, and those tags' parents, up to the top level. The vault's loaders also return a
 * signed-in visitor's personal tags and the owner's links on their canonical papers, which don't
 * belong on the public page. The parents do: without them, a vault whose papers carry only nested
 * tags had no top-level tags, so the analytics treemap (and tag nesting) had nothing to start from.
 */
export function publicVaultTagging(
  content: { publication_tags: PublicationTag[]; tags: Tag[] },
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
