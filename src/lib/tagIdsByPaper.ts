import type { Publication, PublicationTag } from '@/types/database';

/**
 * Each paper's tag ids, from tag links: an entry for every one of `papers`, empty when untagged. A
 * link is to a vault's copy of a paper, or to a library paper.
 */
export function tagIdsByPaper(links: PublicationTag[], papers: Pick<Publication, 'id'>[]): Record<string, string[]> {
  const byPaper: Record<string, string[]> = {};
  for (const link of links) {
    const paperId = link.vault_publication_id || link.publication_id;
    if (paperId) (byPaper[paperId] ??= []).push(link.tag_id);
  }
  return Object.fromEntries(papers.map((paper) => [paper.id, byPaper[paper.id] ?? []]));
}
