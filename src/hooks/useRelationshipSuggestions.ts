import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Publication, PublicationRelation } from '@/types/database';
import type { usePublicationRelations } from '@/hooks/usePublicationRelations';
import {
  buildSuggestionsFromCitationGraph, fetchCitationGraph, findRelationshipSuggestions, suggestionKey,
  withoutExistingRelations, type CitationGraph, type RelationshipSuggestion,
} from '@/lib/relationshipSuggestions';
import { formatSemanticScholarErrorMessage } from '@/lib/semanticScholar';
import { showToast } from '@/lib/toast';

type Relations = ReturnType<typeof usePublicationRelations>;

interface UseRelationshipSuggestionsOptions {
  /** The dialog is open: a new paper's citations are only fetched then. */
  open: boolean;
  /** The paper being edited; null while a new one is being filled in. */
  publication: Publication | null | undefined;
  /** The vault's papers: the candidates, and the id space a relation is saved in. None outside a vault. */
  vaultPublications: Publication[] | undefined;
  relations: Relations['relations'];
  addRelation: Relations['addRelation'];
  /** A new paper's DOI as typed: its citations are fetched early, and matched once it's saved. */
  newPaperDoi: string | null | undefined;
}

/** Adds suggestions not already in the list. */
const merge = (prev: RelationshipSuggestion[], found: RelationshipSuggestion[]) => {
  const existingKeys = new Set(prev.map(suggestionKey));
  return [...prev, ...found.filter((s) => !existingKeys.has(suggestionKey(s)))];
};

/**
 * Citation relationships the paper dialog suggests between the paper and the vault's other papers:
 * found by the check_relationships button, or, for a new paper, from its citations fetched as soon
 * as its DOI is typed and matched once it's saved. Approving one adds the relation.
 */
export function useRelationshipSuggestions({
  open, publication, vaultPublications, relations, addRelation, newPaperDoi,
}: UseRelationshipSuggestionsOptions) {
  const [suggestions, setSuggestions] = useState<RelationshipSuggestion[]>([]);
  const [checking, setChecking] = useState(false);
  const [approvingKey, setApprovingKey] = useState<string | null>(null);
  const [pendingCitationGraph, setPendingCitationGraph] = useState<CitationGraph | null>(null);
  const lastCheckedDoiRef = useRef<string | null>(null);

  // usePublicationRelations gives the *joined* related papers (the other paper's own fields plus
  // relation_type/relation_id), not the publication_relations rows the suggestion functions'
  // dedup expects. Rebuild the row shape; direction doesn't matter there (the check is symmetric).
  const existingRelations = useMemo<PublicationRelation[]>(() => {
    if (!publication?.id) return [];
    return relations.map((rel) => ({
      id: rel.relation_id,
      publication_id: publication.id as string,
      related_publication_id: rel.id,
      relation_type: rel.relation_type,
      created_at: rel.created_at,
      created_by: rel.user_id,
    }));
  }, [relations, publication?.id]);

  // The suggestions to show: any that duplicate a relation the paper now has are dropped, whenever
  // its relations change (they can load after the suggestions were built, or be added meanwhile).
  const pending = useMemo(
    () => (publication?.id && vaultPublications
      ? withoutExistingRelations(suggestions, publication.id, existingRelations, vaultPublications)
      : suggestions),
    [suggestions, publication?.id, existingRelations, vaultPublications],
  );

  const check = useCallback(async () => {
    // publication_relations reference vault_publications.id, not publications.id: without a vault
    // (the dashboard's cross-vault library) there's no candidate set, and no id space a relation
    // could be saved into.
    if (!publication?.id || !publication.doi || !vaultPublications) return;
    setChecking(true);
    try {
      const found = await findRelationshipSuggestions(
        { id: publication.id, doi: publication.doi, title: publication.title },
        vaultPublications,
        existingRelations,
      );
      setSuggestions((prev) => merge(prev, found));
    } catch (error) {
      showToast({
        title: 'Could not check for relationships',
        description: formatSemanticScholarErrorMessage(error),
        severity: 'error',
      });
    } finally {
      setChecking(false);
    }
  }, [publication, vaultPublications, existingRelations]);

  const approve = useCallback(async (suggestion: RelationshipSuggestion) => {
    if (!publication?.id) return;
    setApprovingKey(suggestionKey(suggestion));
    try {
      const isCurrentSource = suggestion.sourcePublicationId === publication.id;
      const otherId = isCurrentSource ? suggestion.targetPublicationId : suggestion.sourcePublicationId;
      const success = await addRelation(otherId, 'cites', isCurrentSource ? 'outgoing' : 'incoming');
      if (success) setSuggestions((prev) => prev.filter((s) => suggestionKey(s) !== suggestionKey(suggestion)));
    } finally {
      setApprovingKey(null);
    }
  }, [publication, addRelation]);

  const dismiss = useCallback((suggestion: RelationshipSuggestion) => {
    setSuggestions((prev) => prev.filter((s) => suggestionKey(s) !== suggestionKey(suggestion)));
  }, []);

  /** Drops every suggestion (the user discarded them). */
  const clear = useCallback(() => setSuggestions([]), []);

  /** Starts over, for another paper or a fresh open: nothing carries over between papers. */
  const reset = useCallback(() => {
    setSuggestions([]);
    setPendingCitationGraph(null);
    setChecking(false);
    setApprovingKey(null);
    lastCheckedDoiRef.current = null;
  }, []);

  // A new paper: fetch its citations as soon as a DOI is typed, so the round trip runs while the
  // rest of the form is filled in. Matching needs a real id, so it waits for the save (below).
  // Only while the dialog is open: closing it clears the paper but not the form, and that used to
  // look like a new paper with a DOI, fetching the closed paper's citations and putting
  // them back as suggestions when it was reopened.
  useEffect(() => {
    if (!open || publication) return;
    const doi = newPaperDoi?.trim();
    if (!doi || doi === lastCheckedDoiRef.current) return;

    lastCheckedDoiRef.current = doi;
    setChecking(true);
    fetchCitationGraph(doi)
      .then((graph) => {
        if (graph) setPendingCitationGraph(graph);
      })
      .catch(() => {
        // Best effort: a failed early check only means no suggestions after the save; the
        // check_relationships button still works.
      })
      .finally(() => setChecking(false));
  }, [open, newPaperDoi, publication]);

  // Once the new paper is saved (it has an id), build suggestions from the early fetch, without a
  // second round trip, then drop it: it's used.
  useEffect(() => {
    if (!publication?.id || !pendingCitationGraph || !vaultPublications) return;
    const built = buildSuggestionsFromCitationGraph(
      { id: publication.id, title: publication.title },
      pendingCitationGraph,
      vaultPublications,
      existingRelations,
    );
    setSuggestions((prev) => merge(prev, built));
    setPendingCitationGraph(null);
  }, [publication, pendingCitationGraph, vaultPublications, existingRelations]);

  return { suggestions: pending, checking, approvingKey, check, approve, dismiss, clear, reset };
}
