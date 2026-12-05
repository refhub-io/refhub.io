import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Publication } from '@/types/database';
import { showToast } from '@/lib/toast';
import { createPublicationSyncPatch, getPublicationSyncDiffs, type PublicationSyncDiff } from '@/lib/publicationSync';
import { syncFeedback } from '@/lib/publicationSyncFeedback';
import { fetchSemanticScholarMetadataByDoi, formatSemanticScholarErrorMessage } from '@/lib/semanticScholar';

/** Seconds before the same paper can be checked again. */
export const SYNC_COOLDOWN_SECONDS = 10;

interface UsePublicationSyncOptions {
  /** Saves the selected fields to the paper. Throws on failure; the hook reports it. */
  writePatch: (publicationId: string, patch: Partial<Publication>) => Promise<void>;
  /** Runs after a successful apply, for the page's own state. */
  onApplied?: (publicationId: string, patch: Partial<Publication>) => void | Promise<void>;
  /** False makes apply a no-op, as for vault viewers. */
  canEdit?: boolean;
}

/**
 * Semantic Scholar sync for a list of papers, shared by the dashboard and the vault page: checking
 * a paper (with a per-paper cooldown), the preview dialog's state, and applying the chosen fields.
 * The page decides how a patch is written and what else follows.
 */
export function usePublicationSync({ writePatch, onApplied, canEdit = true }: UsePublicationSyncOptions) {
  const [syncDiffsByPublication, setSyncDiffsByPublication] = useState<Record<string, PublicationSyncDiff[]>>({});
  const [syncLoadingIds, setSyncLoadingIds] = useState<Set<string>>(new Set());
  const [syncPreviewPublication, setSyncPreviewPublication] = useState<Publication | null>(null);
  const [syncCooldowns, setSyncCooldowns] = useState<Record<string, number>>({});
  // The sync dialog's field list, where feedback about the open dialog is anchored
  const publicationSyncDialogRef = useRef<HTMLDivElement | null>(null);

  const syncDiffCounts = useMemo(
    () => Object.fromEntries(Object.entries(syncDiffsByPublication).map(([id, diffs]) => [id, diffs.length])),
    [syncDiffsByPublication],
  );

  // Counts each paper's cooldown down once a second
  useEffect(() => {
    if (!Object.values(syncCooldowns).some((seconds) => seconds > 0)) return;
    const timer = window.setTimeout(() => {
      setSyncCooldowns((prev) => {
        const next: Record<string, number> = {};
        for (const [id, seconds] of Object.entries(prev)) {
          const remaining = Math.max(0, seconds - 1);
          if (remaining > 0) next[id] = remaining;
        }
        return next;
      });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [syncCooldowns]);

  const checkSync = useCallback(async (publication: Publication, feedbackSource?: Element | RefObject<Element | null> | null) => {
    // Without a source (sync started from a list menu), feedback anchors to the sync dialog when
    // it's open and is centred otherwise.
    const source = feedbackSource ?? publicationSyncDialogRef.current;

    if (!publication.doi) {
      showToast({ ...syncFeedback.needsDoi(), source });
      return;
    }
    if ((syncCooldowns[publication.id] || 0) > 0 || syncLoadingIds.has(publication.id)) return;

    setSyncCooldowns((prev) => ({ ...prev, [publication.id]: SYNC_COOLDOWN_SECONDS }));
    setSyncLoadingIds((prev) => new Set(prev).add(publication.id));
    try {
      const metadata = await fetchSemanticScholarMetadataByDoi(publication.doi);
      if (!metadata) {
        setSyncDiffsByPublication((prev) => ({ ...prev, [publication.id]: [] }));
        showToast({ ...syncFeedback.noMatch(), source });
        return;
      }
      const diffs = getPublicationSyncDiffs(publication, metadata);
      setSyncDiffsByPublication((prev) => ({ ...prev, [publication.id]: diffs }));
      if (diffs.length > 0) {
        setSyncPreviewPublication(publication);
        showToast({ ...syncFeedback.updatesFound(diffs.length), source });
      } else {
        showToast({ ...syncFeedback.upToDate(), source });
      }
    } catch (error) {
      showToast({ ...syncFeedback.checkFailed(formatSemanticScholarErrorMessage(error)), source });
    } finally {
      setSyncLoadingIds((prev) => {
        const next = new Set(prev);
        next.delete(publication.id);
        return next;
      });
    }
  }, [syncCooldowns, syncLoadingIds]);

  const applySync = useCallback(async (selectedDiffs: PublicationSyncDiff[]) => {
    if (!syncPreviewPublication || !canEdit || selectedDiffs.length === 0) return;
    const publicationId = syncPreviewPublication.id;
    const patch = createPublicationSyncPatch(selectedDiffs);

    try {
      await writePatch(publicationId, patch);
    } catch (error) {
      // Inside the dialog, which stays open for another try
      showToast({ ...syncFeedback.applyFailed((error as Error)?.message), source: publicationSyncDialogRef.current });
      return;
    }

    // Centred: the dialog this came from closes now.
    showToast({ ...syncFeedback.applied(selectedDiffs.length), source: null });
    setSyncDiffsByPublication((prev) => ({ ...prev, [publicationId]: [] }));
    setSyncPreviewPublication(null);
    await onApplied?.(publicationId, patch);
  }, [syncPreviewPublication, canEdit, writePatch, onApplied]);

  return {
    syncDiffCounts,
    syncLoadingIds,
    syncCooldowns,
    checkSync,
    /** Props for PublicationSyncDialog */
    dialogProps: {
      open: !!syncPreviewPublication,
      onOpenChange: (open: boolean) => { if (!open) setSyncPreviewPublication(null); },
      diffs: syncPreviewPublication ? syncDiffsByPublication[syncPreviewPublication.id] || [] : [],
      onApply: applySync,
      feedbackRef: publicationSyncDialogRef,
    },
  };
}
