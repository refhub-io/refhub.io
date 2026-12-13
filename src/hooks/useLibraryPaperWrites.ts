import { useCallback, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import * as paperWrites from '@/lib/paperWrites';
import { replacePaperTags, type PaperRow } from '@/lib/paperRows';
import { syncDrivePdfAsset } from '@/lib/pdfAssets';
import { updatePublicationReadingState } from '@/lib/publicationReadingState';
import { showToast } from '@/lib/toast';
import type { PaperWriter } from '@/hooks/useSavePublication';
import type { Publication } from '@/types/database';

/** What the "all papers" list offers for updating its loaded papers (usePagedLibrary). */
interface LoadedPapers {
  /** Which row each loaded entry is, as the server listed it. */
  rowsMap: Record<string, PaperRow>;
  patchPaper: (id: string, patch: Partial<Publication>) => void;
  setPaperTags: (id: string, tagIds: string[]) => void;
  setPaperPdf: (id: string, url: string | null) => void;
}

/**
 * Writes to the papers "all papers" lists. A paper is listed under its library record, or under a
 * vault copy when the user can't read the record (or there is none); the list says which (#266),
 * so each write goes straight to that row, without asking the database. Every write also syncs the paper's other copies, in one transaction
 * (#260), and updates the loaded list; `onPapersChanged` follows anything the whole-library copy
 * would no longer match.
 */
export function useLibraryPaperWrites({ userId, papers, onPapersChanged }: {
  userId: string | undefined;
  papers: LoadedPapers;
  onPapersChanged: () => void;
}) {
  const { rowsMap, patchPaper, setPaperTags, setPaperPdf } = papers;
  const rowOf = useCallback((id: string): PaperRow => {
    const row = rowsMap[id];
    if (!row) throw new Error('This paper is no longer in the list. Reload the page and try again.');
    return row;
  }, [rowsMap]);

  /** The paper dialog's writes: fields, tags and the Drive PDF link. */
  const paperWriter = useMemo<PaperWriter>(() => ({
    fields: async (pub, data) => {
      const row = rowOf(pub.id);
      const saved = row.vaultCopy
        ? await paperWrites.updateVaultPublication(supabase, pub.id, { ...data, updated_at: new Date().toISOString(), updated_by: userId })
        : await paperWrites.updatePublication(supabase, pub.id, data);
      patchPaper(pub.id, saved as Partial<Publication>);
      return saved as Partial<Publication>;
    },
    tags: async (pub, tagIds) => {
      const row = rowOf(pub.id);
      await replacePaperTags(supabase, { id: pub.id, vaultCopy: row.vaultCopy }, tagIds);
      setPaperTags(pub.id, tagIds);
      onPapersChanged();
    },
    // Fans out to the library record and every copy of the paper, like bibliographic fields.
    pdf: async (pub, url) => {
      if (!userId) throw new Error('Sign in to save a Drive PDF link.');
      const row = rowOf(pub.id);
      await syncDrivePdfAsset(supabase, {
        userId,
        publicationId: row.vaultCopy ? row.originalId : pub.id,
        storedPdfUrl: url,
        originVaultPublicationId: row.vaultCopy ? pub.id : null,
      });
      setPaperPdf(pub.id, url);
    },
  }), [userId, rowOf, patchPaper, setPaperTags, setPaperPdf, onPapersChanged]);

  /** A sync's changes to a paper, written to its row. */
  const writeSyncPatch = useCallback(async (publicationId: string, patch: Partial<Publication>) => {
    if (rowOf(publicationId).vaultCopy) {
      await paperWrites.updateVaultPublication(supabase, publicationId, patch);
    } else {
      await paperWrites.updatePublication(supabase, publicationId, patch);
    }
  }, [rowOf]);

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
    let error: Error | null;
    try {
      ({ error } = await updatePublicationReadingState(supabase, { id: pub.id, vaultCopy: rowOf(pub.id).vaultCopy }, patch));
    } catch (err) {
      error = err as Error;
    }
    if (error) {
      patchPaper(pub.id, { reading_state: pub.reading_state, important: pub.important });
      showToast({ title: 'error_updating_paper', description: error.message, severity: 'error', source: null });
    }
  }, [patchPaper, rowOf]);

  return { paperWriter, writeSyncPatch, showSyncPatch, updateReadingState };
}
