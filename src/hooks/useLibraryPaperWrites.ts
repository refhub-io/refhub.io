import { useCallback, useMemo, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import * as paperWrites from '@/lib/paperWrites';
import { findPaperRow, replacePaperTags, type PaperRow } from '@/lib/paperRows';
import { syncDrivePdfAsset } from '@/lib/pdfAssets';
import { updatePublicationReadingState } from '@/lib/publicationReadingState';
import { showToast } from '@/lib/toast';
import type { PaperWriter } from '@/hooks/useSavePublication';
import type { Publication } from '@/types/database';

/** What the "all papers" list offers for updating its loaded papers (usePagedLibrary). */
interface LoadedPapers {
  patchPaper: (id: string, patch: Partial<Publication>) => void;
  setPaperTags: (id: string, tagIds: string[]) => void;
  setPaperPdf: (id: string, url: string | null) => void;
}

/**
 * Writes to the papers "all papers" lists. A paper is listed under its library record, or under a
 * vault copy when the user can't read the record (or there is none), so each write goes to the
 * row the listed id names. Every write also syncs the paper's other copies, in one transaction
 * (#260), and updates the loaded list; `onPapersChanged` follows anything the whole-library copy
 * would no longer match.
 */
export function useLibraryPaperWrites({ userId, papers, onPapersChanged }: {
  userId: string | undefined;
  papers: LoadedPapers;
  onPapersChanged: () => void;
}) {
  const { patchPaper, setPaperTags, setPaperPdf } = papers;
  const paperRowsRef = useRef(new Map<string, PaperRow>());
  const paperRowOf = useCallback(async (id: string) => {
    const known = paperRowsRef.current.get(id);
    if (known) return known;
    const row = await findPaperRow(supabase, id);
    paperRowsRef.current.set(id, row);
    return row;
  }, []);

  /** The paper dialog's writes: fields, tags and the Drive PDF link. */
  const paperWriter = useMemo<PaperWriter>(() => ({
    fields: async (pub, data) => {
      paperRowsRef.current.delete(pub.id);
      const row = await paperRowOf(pub.id);
      const saved = row.vaultCopy
        ? await paperWrites.updateVaultPublication(supabase, pub.id, { ...data, updated_at: new Date().toISOString(), updated_by: userId })
        : await paperWrites.updatePublication(supabase, pub.id, data);
      patchPaper(pub.id, saved as Partial<Publication>);
      return saved as Partial<Publication>;
    },
    tags: async (pub, tagIds) => {
      const row = await paperRowOf(pub.id);
      await replacePaperTags(supabase, { id: pub.id, vaultCopy: row.vaultCopy }, tagIds);
      setPaperTags(pub.id, tagIds);
      onPapersChanged();
    },
    // Fans out to the library record and every copy of the paper, like bibliographic fields.
    pdf: async (pub, url) => {
      if (!userId) throw new Error('Sign in to save a Drive PDF link.');
      const row = await paperRowOf(pub.id);
      await syncDrivePdfAsset(supabase, {
        userId,
        publicationId: row.vaultCopy ? row.originalId : pub.id,
        storedPdfUrl: url,
        originVaultPublicationId: row.vaultCopy ? pub.id : null,
      });
      setPaperPdf(pub.id, url);
    },
  }), [userId, paperRowOf, patchPaper, setPaperTags, setPaperPdf, onPapersChanged]);

  /** A sync's changes to a paper, written to the row its id names. */
  const writeSyncPatch = useCallback(async (publicationId: string, patch: Partial<Publication>) => {
    const { data: vaultCopy, error: lookupError } = await supabase
      .from('vault_publications')
      .select('id')
      .eq('id', publicationId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (vaultCopy) {
      await paperWrites.updateVaultPublication(supabase, publicationId, patch);
    } else {
      await paperWrites.updatePublication(supabase, publicationId, patch);
    }
  }, []);

  /** After a sync was written: the loaded paper shows it, and the whole library reloads on next use. */
  const showSyncPatch = useCallback((publicationId: string, patch: Partial<Publication>) => {
    patchPaper(publicationId, patch);
    onPapersChanged();
  }, [patchPaper, onPapersChanged]);

  /** Reading state and importance, shown at once and undone if the write fails. */
  const updateReadingState = useCallback(async (
    pub: Publication,
    patch: Partial<Pick<Publication, 'reading_state' | 'important'>>,
  ) => {
    patchPaper(pub.id, patch);
    const { error } = await updatePublicationReadingState(supabase, pub.id, patch);
    if (error) {
      patchPaper(pub.id, { reading_state: pub.reading_state, important: pub.important });
      showToast({ title: 'error_updating_paper', description: error.message, severity: 'error', source: null });
    }
  }, [patchPaper]);

  return { paperWriter, writeSyncPatch, showSyncPatch, updateReadingState };
}
