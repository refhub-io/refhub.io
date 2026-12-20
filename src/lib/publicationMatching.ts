import type { Publication } from '@/types/database';
import type { SSPaper } from '@/lib/semanticScholar';
import { findDuplicate, matchesWithPartialAuthors, type DupeCheckable } from '@/lib/dupeDetection';

const toCheckable = (paper: SSPaper): DupeCheckable => ({
  title: paper.title,
  authors: paper.authors?.map((author) => author.name) ?? [],
  year: paper.year,
  doi: paper.externalIds?.DOI ?? null,
});

/**
 * Finds the vault publication matching `paper`, if any, by the same rule as manual add, import
 * and the inbox (lib/dupeDetection findDuplicate): same DOI, or a strict title/author/year match.
 * Returns the matched Publication (not just a boolean) so callers that need to build a reference
 * to it don't have to re-scan.
 */
export function findMatchingPublication(paper: SSPaper, vaultPublications: Publication[]): Publication | null {
  return findDuplicate(toCheckable(paper), vaultPublications)?.publication ?? null;
}

export function isAlreadyInVault(paper: SSPaper, vaultPublications: Publication[]): boolean {
  return findMatchingPublication(paper, vaultPublications) !== null;
}

/**
 * The relationship scans' rule: a duplicate by the strict rule, or else a paper whose author list
 * is incomplete on one side (#430). A wrong match here is only a suggestion to dismiss.
 */
function findSamePaper(candidate: DupeCheckable, publications: Publication[]): Publication | null {
  return findDuplicate(candidate, publications)?.publication
    ?? publications.find((pub) => matchesWithPartialAuthors(candidate, pub))
    ?? null;
}

/** The vault publication that `paper`, a reference or citation of another paper, refers to, if any. */
export function findCitedPublication(paper: SSPaper, vaultPublications: Publication[]): Publication | null {
  return findSamePaper(toCheckable(paper), vaultPublications);
}

/** Whether any of `publications` is another copy of `publication`, by the relationship scans' rule. */
export function hasCopyAmong(publication: Publication, publications: Publication[]): boolean {
  return findSamePaper(publication, publications) !== null;
}
