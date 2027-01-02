import type { Publication, PublicationTag } from '@/types/database';
import type { WholeVault } from './vaultPaging';

/** What a merge changed, as the duplicates dialog reports it. */
export interface MergeOutcome {
  survivorId: string;
  loserId: string;
  survivorPatch: Partial<Publication>;
  /** The kept side's stored pdf after the merge, when the dialog knows it (undefined: it doesn't). */
  pdfUrl?: string;
}

/**
 * A merge, applied to the vault on screen without loading it again (which is slow on a large vault):
 * the vault content applies it to the loaded papers and to its whole-vault copy, in place.
 */
export function applyMergeLocally(actions: { applyMerge: (merged: MergeOutcome) => void }, merged: MergeOutcome) {
  actions.applyMerge(merged);
}

/** The loaded papers after a merge: the merged-away copy goes, the kept one takes its fields. */
export function mergeIntoPublications(publications: Publication[], m: MergeOutcome): Publication[] {
  return publications
    .filter((p) => p.id !== m.loserId)
    .map((p) => (p.id === m.survivorId ? { ...p, ...m.survivorPatch } : p));
}

/** Tag links after a merge: the dropped copy's move to the kept one, unless it already has that tag. */
export function mergeIntoTags(links: PublicationTag[], m: MergeOutcome): PublicationTag[] {
  const keptTags = new Set(links.filter((l) => l.vault_publication_id === m.survivorId).map((l) => l.tag_id));
  return links.flatMap((l) => {
    if (l.vault_publication_id !== m.loserId) return [l];
    if (keptTags.has(l.tag_id)) return [];
    keptTags.add(l.tag_id);
    return [{ ...l, vault_publication_id: m.survivorId }];
  });
}

/** The loaded pdfs after a merge: the dropped copy's entry goes; the kept copy shows the merge's pdf. */
export function mergeIntoPdfMap<T extends string | null>(map: Record<string, T>, m: MergeOutcome): Record<string, T> {
  const { [m.loserId]: loserPdf, ...rest } = map;
  if (m.pdfUrl !== undefined) return { ...rest, [m.survivorId]: m.pdfUrl as T };
  return rest[m.survivorId] || !loserPdf ? rest : { ...rest, [m.survivorId]: loserPdf };
}

/** The cached whole vault after a merge, as merge_vault_copies leaves the database. */
export function mergeIntoWholeVault(whole: WholeVault, m: MergeOutcome): WholeVault {
  const seen = new Set<string>();
  const relations = whole.publicationRelations.flatMap((r) => {
    const from = r.publication_id === m.loserId ? m.survivorId : r.publication_id;
    const to = r.related_publication_id === m.loserId ? m.survivorId : r.related_publication_id;
    const key = `${from}>${to}:${r.relation_type}`;
    if (from === to || seen.has(key)) return [];
    seen.add(key);
    return [from === r.publication_id && to === r.related_publication_id ? r : { ...r, publication_id: from, related_publication_id: to }];
  });
  return {
    publications: mergeIntoPublications(whole.publications, m),
    publicationTags: mergeIntoTags(whole.publicationTags, m),
    publicationRelations: relations,
    pdfAssetsMap: mergeIntoPdfMap(whole.pdfAssetsMap, m),
  };
}

/**
 * The rows a merge just changed, for a few seconds: their realtime echoes are this change, already
 * applied here, so they needn't drop and reload the whole-vault copy.
 */
export function createEchoGuard(now: () => number = Date.now, ttlMs = 8000) {
  let ids = new Set<string>();
  let until = 0;
  return {
    expect(changed: string[]) { ids = new Set(changed); until = now() + ttlMs; },
    isEcho(...rowIds: (string | null | undefined)[]) {
      return now() < until && rowIds.some((id) => !!id && ids.has(id));
    },
  };
}
