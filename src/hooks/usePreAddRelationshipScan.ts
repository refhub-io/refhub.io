import { useCallback, useEffect, useRef, useState } from 'react';
import type { Publication } from '@/types/database';
import { supabase } from '@/integrations/supabase/client';
import { formatVaultPublication } from '@/lib/formatVaultPublication';
import {
  buildSuggestionsFromCitationGraph,
  fetchCitationGraph,
  suggestionKey,
  type CitationGraph,
  type RelationshipSuggestion,
} from '@/lib/relationshipSuggestions';
import { logger } from '@/lib/logger';

/** One target vault's scan: what it found, and what's been approved to link once the paper is added. */
export interface VaultScan {
  suggestions: RelationshipSuggestion[];
  staged: RelationshipSuggestion[];
}

/**
 * The library tab's pre-add relationship scan, for every vault the paper is about to be added to
 * (#222). The selected paper's canonical `publications.id` is real before the add, so it doubles
 * as the suggestions' placeholder id; approvals are staged per vault and only written once the add
 * has made each vault's copy (`commit`).
 *
 * The citation graph depends only on the paper, so it's fetched once (and kept for rescans) and
 * matched against each vault's papers locally: scanning three vaults costs the API what one does.
 */
export function usePreAddRelationshipScan(publication: Publication | null, selectedVaultIds: string[], open: boolean) {
  const [scans, setScans] = useState<Record<string, VaultScan>>({});
  const [scanning, setScanning] = useState(false);
  const graphRef = useRef<{ publicationId: string; graph: CitationGraph | null } | null>(null);
  // The paper on screen: a scan that finishes after the paper changed is dropped.
  const currentPublicationId = useRef<string | null>(null);
  currentPublicationId.current = publication?.id ?? null;

  const reset = useCallback(() => {
    setScans({});
    setScanning(false);
  }, []);

  // The host dialog keeps this mounted across opens: a close (X, Escape, outside click) clears it.
  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  // A different paper makes every result stale.
  useEffect(() => {
    reset();
    graphRef.current = null;
  }, [publication?.id, reset]);

  // Deselecting a vault drops only that vault's results: approvals staged for the others stay.
  const selectedKey = [...selectedVaultIds].sort().join(',');
  useEffect(() => {
    const selected = new Set(selectedKey ? selectedKey.split(',') : []);
    setScans((current) => {
      const kept = Object.entries(current).filter(([vaultId]) => selected.has(vaultId));
      return kept.length === Object.keys(current).length ? current : Object.fromEntries(kept);
    });
  }, [selectedKey]);

  /** Scans every selected vault; throws when the graph or a vault's papers can't be loaded. */
  const scan = async () => {
    const doi = publication?.doi?.trim();
    if (!publication || !doi || selectedVaultIds.length === 0) return;
    const vaultIds = [...selectedVaultIds];
    setScanning(true);
    try {
      if (graphRef.current?.publicationId !== publication.id) {
        graphRef.current = { publicationId: publication.id, graph: await fetchCitationGraph(doi) };
      }
      const graph = graphRef.current.graph;
      const perVault = await Promise.all(vaultIds.map(async (vaultId) => {
        if (!graph) return [vaultId, []] as const;
        const { data, error } = await supabase.from('vault_publications').select('*').eq('vault_id', vaultId);
        if (error) throw error;
        const found = buildSuggestionsFromCitationGraph(
          { id: publication.id, title: publication.title },
          graph,
          (data || []).map(formatVaultPublication),
          [],
        );
        return [vaultId, found] as const;
      }));
      if (currentPublicationId.current !== publication.id) return;
      setScans((current) => {
        const next = { ...current };
        for (const [vaultId, found] of perVault) {
          const staged = current[vaultId]?.staged ?? [];
          const stagedKeys = new Set(staged.map(suggestionKey));
          next[vaultId] = { staged, suggestions: found.filter((s) => !stagedKeys.has(suggestionKey(s))) };
        }
        return next;
      });
    } finally {
      setScanning(false);
    }
  };

  const approve = (vaultId: string, suggestion: RelationshipSuggestion) => {
    setScans((current) => {
      const scan = current[vaultId];
      if (!scan) return current;
      return {
        ...current,
        [vaultId]: {
          staged: [...scan.staged, suggestion],
          suggestions: scan.suggestions.filter((s) => suggestionKey(s) !== suggestionKey(suggestion)),
        },
      };
    });
  };

  const dismiss = (vaultId: string, suggestion: RelationshipSuggestion) => {
    setScans((current) => {
      const scan = current[vaultId];
      if (!scan) return current;
      return { ...current, [vaultId]: { ...scan, suggestions: scan.suggestions.filter((s) => suggestionKey(s) !== suggestionKey(suggestion)) } };
    });
  };

  const stagedCount = Object.values(scans).reduce((n, scan) => n + scan.staged.length, 0);

  return { scans, scanning, scan, approve, dismiss, stagedCount, reset };
}

/**
 * Writes the relations staged for each vault, now that the add has made the paper's copy there:
 * publication_relations points at vault_publications ids, so each vault's placeholder (the
 * canonical id) is swapped for that vault's new copy. Returns the vaults whose links failed.
 */
export async function commitStagedRelations(
  originalPublicationId: string,
  scans: Record<string, VaultScan>,
  userId: string,
): Promise<{ vaultId: string; message: string }[]> {
  const pending = Object.entries(scans).filter(([, scan]) => scan.staged.length > 0);
  const outcomes = await Promise.all(pending.map(async ([vaultId, scan]) => {
    try {
      const { data: copy, error } = await supabase
        .from('vault_publications')
        .select('id')
        .eq('vault_id', vaultId)
        .eq('original_publication_id', originalPublicationId)
        .maybeSingle();
      if (error) throw error;
      if (!copy) {
        logger.error('usePreAddRelationshipScan', 'Could not resolve the vault_publications copy to commit staged relationships', { vaultId, originalPublicationId });
        return { vaultId, message: "Couldn't find its new vault copy to link against." };
      }
      const rows = scan.staged.map((s) => ({
        publication_id: s.sourcePublicationId === originalPublicationId ? copy.id : s.sourcePublicationId,
        related_publication_id: s.targetPublicationId === originalPublicationId ? copy.id : s.targetPublicationId,
        relation_type: 'cites' as const,
        created_by: userId,
      }));
      const { error: insertError } = await supabase.from('publication_relations').insert(rows);
      if (insertError) {
        logger.error('usePreAddRelationshipScan', 'Failed to commit staged relationship suggestions after add', insertError);
        return { vaultId, message: insertError.message };
      }
      return null;
    } catch (error) {
      return { vaultId, message: error instanceof Error ? error.message : 'Unknown error' };
    }
  }));
  return outcomes.filter((o): o is { vaultId: string; message: string } => o !== null);
}
