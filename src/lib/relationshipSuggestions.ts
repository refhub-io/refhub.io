import type { Publication, PublicationRelation } from '@/types/database';
import { getReferences, getCitations, lookupPaperByDOI, type SSPaper } from '@/lib/semanticScholar';
import { findMatchingPublication } from '@/lib/publicationMatching';
import { findDuplicate } from '@/lib/dupeDetection';

export interface RelationshipSuggestion {
  /** the "citing" paper */
  sourcePublicationId: string;
  sourceTitle: string;
  /** the "cited" paper */
  targetPublicationId: string;
  targetTitle: string;
  discoveredVia: 'references' | 'citations';
}

/** Identifies a suggestion by the pair of papers it would relate. */
export function suggestionKey(suggestion: RelationshipSuggestion): string {
  return `${suggestion.sourcePublicationId}:${suggestion.targetPublicationId}`;
}

export interface CitationGraph {
  references: SSPaper[];
  citations: SSPaper[];
}

/**
 * Network-only half of the engine — needs just a DOI, not a saved
 * publication id. Callers that don't have a real id yet (a paper still
 * being added) can start this the moment a DOI is known, and defer
 * buildSuggestionsFromCitationGraph until the id exists.
 */
export async function fetchCitationGraph(doi: string): Promise<CitationGraph | null> {
  const paperId = await lookupPaperByDOI(doi);
  if (!paperId) return null;

  const [references, citations] = await Promise.all([
    getReferences(paperId),
    getCitations(paperId),
  ]);

  return { references, citations };
}

/**
 * Whether `paperId` is already related to `otherId`, in either direction, or to another copy of
 * that same paper in the vault (same DOI, or a strict title/author/year match): a vault can hold
 * two copies of a paper, and a suggestion may match one while the relation points at the other.
 */
export function isAlreadyRelated(
  paperId: string,
  otherId: string,
  existingRelations: PublicationRelation[],
  vaultPublications: Publication[],
): boolean {
  const partnerIds = new Set<string>();
  for (const rel of existingRelations) {
    if (rel.publication_id === paperId) partnerIds.add(rel.related_publication_id);
    else if (rel.related_publication_id === paperId) partnerIds.add(rel.publication_id);
  }
  if (partnerIds.has(otherId)) return true;
  const other = vaultPublications.find((pub) => pub.id === otherId);
  if (!other || partnerIds.size === 0) return false;
  const partners = vaultPublications.filter((pub) => partnerIds.has(pub.id));
  return findDuplicate(other, partners) !== null;
}

/**
 * The suggestions for `paperId` that don't duplicate a relation it already has. Suggestions are
 * kept while the dialog is open, so this is applied again whenever its relations change: relations
 * that load late, or that are added meanwhile, drop the suggestions they cover.
 */
export function withoutExistingRelations(
  suggestions: RelationshipSuggestion[],
  paperId: string,
  existingRelations: PublicationRelation[],
  vaultPublications: Publication[],
): RelationshipSuggestion[] {
  return suggestions.filter((suggestion) => {
    const otherId = suggestion.sourcePublicationId === paperId ? suggestion.targetPublicationId : suggestion.sourcePublicationId;
    return !isAlreadyRelated(paperId, otherId, existingRelations, vaultPublications);
  });
}

/**
 * Pure, synchronous match-and-build step — needs the paper's real id.
 * References the paper's citation graph against the vault's existing
 * publications and relations; produces only new, non-duplicate,
 * non-self candidate edges.
 */
export function buildSuggestionsFromCitationGraph(
  paper: { id: string; title: string },
  graph: CitationGraph,
  vaultPublications: Publication[],
  existingRelations: PublicationRelation[],
): RelationshipSuggestion[] {
  const suggestions: RelationshipSuggestion[] = [];
  const seenPairs = new Set<string>();

  const addSuggestion = (
    sourceId: string,
    sourceTitle: string,
    targetId: string,
    targetTitle: string,
    discoveredVia: 'references' | 'citations',
  ) => {
    if (sourceId === targetId) return;
    const otherId = sourceId === paper.id ? targetId : sourceId;
    if (isAlreadyRelated(paper.id, otherId, existingRelations, vaultPublications)) return;

    const pairKey = [sourceId, targetId].sort().join(':');
    if (seenPairs.has(pairKey)) return;
    seenPairs.add(pairKey);

    suggestions.push({ sourcePublicationId: sourceId, sourceTitle, targetPublicationId: targetId, targetTitle, discoveredVia });
  };

  for (const referenced of graph.references) {
    const match = findMatchingPublication(referenced, vaultPublications);
    if (match) addSuggestion(paper.id, paper.title, match.id, match.title, 'references');
  }

  for (const citing of graph.citations) {
    const match = findMatchingPublication(citing, vaultPublications);
    if (match) addSuggestion(match.id, match.title, paper.id, paper.title, 'citations');
  }

  return suggestions;
}

export async function findRelationshipSuggestions(
  paper: { id: string; doi: string | null; title: string },
  vaultPublications: Publication[],
  existingRelations: PublicationRelation[],
): Promise<RelationshipSuggestion[]> {
  if (!paper.doi) return [];

  const graph = await fetchCitationGraph(paper.doi);
  if (!graph) return [];

  return buildSuggestionsFromCitationGraph(paper, graph, vaultPublications, existingRelations);
}
