import { useCallback, useEffect, useState, type RefObject } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import { showError, showToast } from '@/lib/toast';
import { fetchAllRows } from '@/lib/fetchAllRows';
import { fetchRelationsForPublicationIds } from '@/lib/fetchRelations';
import { formatVaultPublication, type VaultPublicationInput } from '@/lib/formatVaultPublication';
import { suggestionKey, type RelationshipSuggestion } from '@/lib/relationshipSuggestions';
import { runVaultRelationshipScan } from '@/lib/vaultRelationshipScan';
import type { SemanticScholarQueueProgress } from '@/lib/semanticScholar';
import type { Publication, PublicationRelation } from '@/types/database';
import type { Tables } from '@/integrations/supabase/types';

/**
 * The vault settings' relationships tab: scans the vault's papers for citation relationships
 * between them, and adds the ones the user approves. Its papers and relations are loaded for
 * `vaultId` itself, never taken from the page: the dialog can be opened for a vault other than the
 * page's (the sidebar's settings gear), and would otherwise scan and label one vault's papers as
 * another's. Everything resets when the vault changes or the dialog closes.
 */
export function useVaultRelationshipScan({ vaultId, open, userId, readOnly, toastSource }: {
  vaultId: string | null;
  open: boolean;
  userId: string | undefined;
  /** An archived vault: nothing is scanned or added. */
  readOnly: boolean;
  /** Where the scan's results and errors show. */
  toastSource: RefObject<Element | null>;
}) {
  const [publications, setPublications] = useState<Publication[]>([]);
  const [relations, setRelations] = useState<PublicationRelation[]>([]);
  const [suggestions, setSuggestions] = useState<RelationshipSuggestion[]>([]);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<SemanticScholarQueueProgress | null>(null);
  const [approvingKey, setApprovingKey] = useState<string | null>(null);
  // Only offered once a plain scan has skipped papers checked recently: before that, forcing would
  // bypass a cache with nothing in it.
  const [canForceRescan, setCanForceRescan] = useState(false);
  // Failed and rate-limited papers in the last scan. Their DOIs never enter the skip cache, so a
  // plain rescan retries them first; the count lets the tab offer that as "rescan_failed".
  const [lastScanFailedCount, setLastScanFailedCount] = useState(0);

  const load = useCallback(async (id: string) => {
    // .order('id') breaks ties: .range() paging needs a fully deterministic order.
    const { data: rows, error: papersError } = await fetchAllRows<Tables<'vault_publications'>>((from, to) =>
      supabase
        .from('vault_publications')
        .select('*')
        .eq('vault_id', id)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to)
    );
    if (papersError) {
      logger.error('VaultDialog', 'fetchVaultRelationshipData: vault_publications fetch failed', papersError);
      return;
    }
    // The generated row allows nulls the hand-written VaultPublicationInput doesn't (#267 aligns them).
    setPublications(rows.map((row) => formatVaultPublication(row as unknown as VaultPublicationInput)));

    const ids = new Set<string>([
      ...rows.map((vp) => vp.id).filter((x): x is string => Boolean(x)),
      ...rows.map((vp) => vp.original_publication_id).filter((x): x is string => Boolean(x)),
    ]);
    if (ids.size === 0) {
      setRelations([]);
      return;
    }
    // Filtered on the server to this vault's ids and paged, in chunks so a large vault can't push
    // the id list past URL length limits.
    const { data: found, error: relationsError } = await fetchRelationsForPublicationIds(supabase, Array.from(ids));
    if (relationsError) {
      logger.error('VaultDialog', 'fetchVaultRelationshipData: publication_relations fetch failed', relationsError);
      return;
    }
    // A backstop for the server-side filter; cheap, as the ids are at hand.
    setRelations((found || []).filter((rel) => ids.has(rel.publication_id) || ids.has(rel.related_publication_id)));
  }, []);

  // A new vault, or the dialog opening: start over, and load that vault's papers and relations.
  useEffect(() => {
    setSuggestions([]);
    setCanForceRescan(false);
    setProgress(null);
    setApprovingKey(null);
    setLastScanFailedCount(0);
    if (!vaultId || !open) {
      setPublications([]);
      setRelations([]);
      return;
    }
    load(vaultId).catch((err) => logger.error('VaultDialog', 'fetchVaultRelationshipData failed:', err));
  }, [vaultId, open, load]);

  const scan = useCallback(async (force = false) => {
    if (readOnly) return;
    setScanning(true);
    setProgress(null);
    let finalProgress: SemanticScholarQueueProgress | null = null;
    try {
      const result = await runVaultRelationshipScan(
        publications,
        relations,
        (next) => {
          finalProgress = next;
          setProgress(next);
        },
        force ? { skipRecentMs: 0 } : undefined,
      );
      const last = finalProgress as SemanticScholarQueueProgress | null;
      setLastScanFailedCount(last ? last.failed + last.rateLimited : 0);
      // From the list as it is now, not inside the updater below: React may run that later.
      const hadSuggestions = suggestions.length > 0;
      const known = new Set(suggestions.map(suggestionKey));
      const added = result.suggestions.filter((s) => !known.has(suggestionKey(s)));
      setSuggestions((prev) => [...prev, ...added]);
      // A forced scan skips nothing, so this clears itself once the user forces one.
      setCanForceRescan(result.skippedCount > 0);
      // Nothing new can mean everything was checked recently: say which, so it doesn't look like
      // the scan did nothing.
      if (added.length === 0) {
        if (result.skippedCount > 0) {
          showToast({
            title: 'No new suggestions',
            description: `${result.skippedCount} paper${result.skippedCount === 1 ? '' : 's'} already checked in the last 24 hours — they'll be re-checked automatically after that, or use force_rescan to check them now.`,
            severity: 'info',
            source: toastSource,
          });
        } else if (hadSuggestions) {
          // Everything found is already listed: "No relationships found" would contradict the list.
          showToast({
            title: 'No new relationships found',
            description: "Scanned this vault's papers with a DOI — nothing beyond the suggestions already listed below.",
            severity: 'info',
            source: toastSource,
          });
        } else {
          showToast({
            title: 'No relationships found',
            description: "Scanned this vault's papers with a DOI and found no citation relationships.",
            severity: 'info',
            source: toastSource,
          });
        }
      }
    } catch (error) {
      showError('Could not scan for relationships', error instanceof Error ? error.message : 'Unknown error', { source: toastSource });
    } finally {
      setScanning(false);
    }
  }, [readOnly, publications, relations, suggestions, toastSource]);

  const approve = useCallback(async (suggestion: RelationshipSuggestion) => {
    if (!userId || readOnly) return;
    setApprovingKey(suggestionKey(suggestion));
    try {
      const relation = {
        publication_id: suggestion.sourcePublicationId,
        related_publication_id: suggestion.targetPublicationId,
        relation_type: 'cites',
        created_by: userId,
      };
      const { error } = await supabase.from('publication_relations').insert(relation);
      if (error) {
        if (error.code === '23505') {
          showError('Already linked', 'These papers are already linked.');
        } else if (error.code === '42501' || error.message?.includes('row-level security')) {
          showError('Permission denied', "You don't have permission to link papers in this vault.");
        } else {
          showError('Could not save relationship', error.message);
        }
        return;
      }
      setSuggestions((prev) => prev.filter((s) => suggestionKey(s) !== suggestionKey(suggestion)));
      // The scan dedups against these: without it, a forced rescan suggested the pair again.
      setRelations((prev) => [...prev, { ...relation, id: `approved:${suggestionKey(suggestion)}`, created_at: new Date().toISOString() }]);
    } finally {
      setApprovingKey(null);
    }
  }, [userId, readOnly]);

  const dismiss = useCallback((suggestion: RelationshipSuggestion) => {
    setSuggestions((prev) => prev.filter((s) => suggestionKey(s) !== suggestionKey(suggestion)));
  }, []);

  /** Drops every suggestion (the user discarded them). */
  const clear = useCallback(() => setSuggestions([]), []);

  return { publications, suggestions, scanning, progress, approvingKey, canForceRescan, lastScanFailedCount, scan, approve, dismiss, clear };
}
