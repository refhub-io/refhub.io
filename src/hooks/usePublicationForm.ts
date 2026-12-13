import { useCallback, useEffect, useRef, useState } from 'react';
import type { Publication } from '@/types/database';
import { emptyPublicationForm, formToSaveData, mergeExternalChanges, publicationToForm, type PublicationForm } from '@/lib/publicationForm';

/**
 * The paper dialog's form: its fields, the comma-separated lists as typed, the chosen tags, and
 * which fields the user has edited. While the dialog is open, changes to the paper made elsewhere
 * come into every field the user hasn't edited, and leaving the page with edits asks first.
 *
 * Resetting is the dialog's: it decides, with `shouldReset`, when it opens or switches paper, and
 * resets the rest of its state in the same step (see PublicationDialog).
 */
export function usePublicationForm(open: boolean, publication: Publication | null | undefined) {
  const [formData, setFormData] = useState<PublicationForm>(emptyPublicationForm);
  const [authorsInput, setAuthorsInput] = useState('');
  const [editorInput, setEditorInput] = useState('');
  const [keywordsInput, setKeywordsInput] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [modifiedFields, setModifiedFields] = useState<Set<string>>(() => new Set());

  // The latest values, for saves started from a keyboard shortcut.
  const formDataRef = useRef(formData);
  const listsRef = useRef({ authors: authorsInput, editor: editorInput, keywords: keywordsInput });
  const selectedTagsRef = useRef(selectedTags);
  useEffect(() => { formDataRef.current = formData; }, [formData]);
  useEffect(() => { listsRef.current = { authors: authorsInput, editor: editorInput, keywords: keywordsInput }; }, [authorsInput, editorInput, keywordsInput]);
  useEffect(() => { selectedTagsRef.current = selectedTags; }, [selectedTags]);

  // Whether the dialog was open, and which paper the form holds.
  const openRef = useRef(open);
  const lastPublicationIdRef = useRef<string | null>(null);

  /** True when the dialog has just opened or moved to another paper: the form should start over. */
  const shouldReset = useCallback((isOpen: boolean, publicationId: string | null) => {
    const isNowOpening = isOpen && !openRef.current;
    const isSwitchingPublication = publicationId !== lastPublicationIdRef.current;
    openRef.current = isOpen;
    if (!isNowOpening && !isSwitchingPublication) return false;
    lastPublicationIdRef.current = publicationId;
    return true;
  }, []);

  /** Starts the form over from a paper, or empty for a new one, with nothing edited. */
  const resetFrom = useCallback((paper: Publication | null | undefined, tagIds: string[]) => {
    setModifiedFields(new Set());
    setFormData(paper ? publicationToForm(paper) : emptyPublicationForm());
    setAuthorsInput(paper ? (paper.authors || []).join(', ') : '');
    setEditorInput(paper ? (paper.editor || []).join(', ') : '');
    setKeywordsInput(paper ? (paper.keywords || []).join(', ') : '');
    setSelectedTags(paper ? tagIds : []);
  }, []);

  // The paper changed elsewhere while the dialog is open: take it into every field not edited here.
  useEffect(() => {
    if (!open || !publication || lastPublicationIdRef.current !== publication.id) return;
    setFormData((prev) => mergeExternalChanges(prev, publication, modifiedFields));
    if (!modifiedFields.has('authors')) setAuthorsInput((publication.authors || []).join(', '));
    if (!modifiedFields.has('editor')) setEditorInput((publication.editor || []).join(', '));
    if (!modifiedFields.has('keywords')) setKeywordsInput((publication.keywords || []).join(', '));
  }, [publication, open, modifiedFields]);

  const trackFieldModification = useCallback((fieldName: string) => {
    setModifiedFields((prev) => new Set(prev).add(fieldName));
  }, []);
  /** Everything is saved. */
  const markSaved = useCallback(() => setModifiedFields(new Set()), []);
  /** One field is back to its saved value. */
  const forgetModification = useCallback((fieldName: string) => {
    setModifiedFields((prev) => {
      const next = new Set(prev);
      next.delete(fieldName);
      return next;
    });
  }, []);

  /** The form as saved now, from state. */
  const saveData = useCallback(
    () => formToSaveData(formData, { authors: authorsInput, editor: editorInput, keywords: keywordsInput }),
    [formData, authorsInput, editorInput, keywordsInput],
  );
  /** The form as saved now, from the latest values (for keyboard saves); `notes` overrides the form's. */
  const saveDataFromRefs = useCallback((notes?: string) => {
    if (notes !== undefined) formDataRef.current = { ...formDataRef.current, notes };
    return formToSaveData(formDataRef.current, listsRef.current);
  }, []);

  const toggleTag = useCallback((tagId: string) => {
    setSelectedTags((prev) => (prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]));
  }, []);

  // Leaving the page with edits asks first.
  const isDirty = modifiedFields.size > 0;
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (open && isDirty) {
        e.preventDefault();
        e.returnValue = 'You have unsaved changes. Are you sure you want to leave?';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [open, isDirty]);

  return {
    formData, setFormData, formDataRef,
    authorsInput, setAuthorsInput, editorInput, setEditorInput, keywordsInput, setKeywordsInput,
    selectedTags, setSelectedTags, selectedTagsRef, toggleTag,
    modifiedFields, isDirty, trackFieldModification, markSaved, forgetModification,
    shouldReset, resetFrom, saveData, saveDataFromRefs,
  };
}
