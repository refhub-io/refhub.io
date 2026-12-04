import { useCallback, type RefObject } from 'react';
import { generateBibtexKey } from '@/lib/bibtex';
import { showToast } from '@/lib/toast';
import type { Publication } from '@/types/database';

type FeedbackSource = Element | RefObject<Element | null> | null;

/** How a page writes a paper. Each throws on failure. */
export interface PaperWriter {
  /** Saves the edited fields. Returns what to merge into the open dialog's paper. */
  fields: (publication: Publication, data: Partial<Publication>) => Promise<Partial<Publication>>;
  /** Replaces the paper's tags with exactly these. */
  tags: (publication: Publication, tagIds: string[]) => Promise<void>;
  /** Stores or clears the paper's Google Drive PDF link. */
  pdf: (publication: Publication, url: string | null) => Promise<void>;
}

export interface UseSavePublicationOptions {
  userId: string | null | undefined;
  canEdit?: boolean;
  /** The paper open in the dialog. The dialog only ever opens on an existing paper. */
  editingPublication: Publication | null;
  setEditingPublication: (publication: Publication) => void;
  /** The paper's current Drive PDF link, as the dialog shows it. An unchanged link isn't written. */
  pdfUrlOf: (publication: Publication) => string | null | undefined;
  write: PaperWriter;
  /** After a save, for the page's own follow-up (logging the activity). */
  onSaved?: (publication: Publication, info: { isAutoSave: boolean }) => void;
}

/**
 * Saving the paper open in PublicationDialog, for the dashboard and the vault page: its fields,
 * then its tags and its Drive PDF link, with the feedback. Each page passes how it writes a paper.
 *
 * Failures show a toast and are rethrown: the dialog keeps itself open, with its unsaved changes,
 * only when onSave throws.
 */
export function useSavePublication({
  userId,
  canEdit = true,
  editingPublication,
  setEditingPublication,
  pdfUrlOf,
  write,
  onSaved,
}: UseSavePublicationOptions) {
  return useCallback(async (
    data: Partial<Publication>,
    tagIds: string[],
    _vaultIds?: string[],
    isAutoSave = false,
    driveUrl?: string | null,
    feedbackSource?: FeedbackSource,
  ): Promise<void> => {
    const source = feedbackSource ?? null;
    const fail = (title: string, error: unknown, fallback: string): never => {
      showToast({ title, description: (error as Error)?.message || fallback, severity: 'error', source });
      throw error;
    };

    const publication = editingPublication;
    if (!userId || !canEdit || !publication) {
      return fail('Could not save paper', new Error(publication ? 'You can’t edit this paper.' : 'Open a paper to save it.'), '');
    }

    let saved: Partial<Publication>;
    try {
      saved = await write.fields(publication, {
        ...data,
        bibtex_key: data.bibtex_key || generateBibtexKey({ ...publication, ...data } as Publication),
      });
    } catch (error) {
      return fail('Could not save paper', error, 'refhub could not save this paper. Your edits are still in the dialog.');
    }

    // The fields are saved; tags and the PDF link are separate writes, so say which of them failed.
    const unsaved: { what: string; error: unknown }[] = [];
    try {
      await write.tags(publication, tagIds);
    } catch (error) {
      unsaved.push({ what: 'tags', error });
    }
    const newUrl = driveUrl === undefined ? undefined : driveUrl || null;
    if (newUrl !== undefined && newUrl !== (pdfUrlOf(publication) ?? null)) {
      try {
        await write.pdf(publication, newUrl);
      } catch (error) {
        unsaved.push({ what: 'Drive PDF link', error });
      }
    }

    // The still-open dialog shows what was saved, after a manual save and an autosave alike.
    setEditingPublication({ ...publication, ...saved } as Publication);
    onSaved?.(publication, { isAutoSave });

    if (unsaved.length > 0) {
      const first = unsaved[0].error as Error;
      return fail(
        `Paper saved, but not its ${unsaved.map((u) => u.what).join(' or ')}`,
        first instanceof Error ? first : new Error(String((first as { message?: string })?.message ?? first)),
        'Try saving again.',
      );
    }
    if (!isAutoSave) showToast({ title: 'Paper updated ✨', source });
  }, [userId, canEdit, editingPublication, setEditingPublication, pdfUrlOf, write, onSaved]);
}
