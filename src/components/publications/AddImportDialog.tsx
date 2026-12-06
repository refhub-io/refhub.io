import { useState, useCallback, useEffect, useRef } from 'react';
import { Publication, Vault, PUBLICATION_TYPES } from '@/types/database';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { parseBibtexWithSkipped, describeSkippedFields, fetchDOIMetadata, generateBibtexKey } from '@/lib/bibtex';
import { orderImportPreviewIndices } from '@/lib/importOrdering';
import { FileText, Link, Upload, Check, X, Library, PenLine } from 'lucide-react';
import { LoadingSpinner } from '@/components/ui/loading';
import { ExistingPaperSelector } from './ExistingPaperSelector';
import { BrowserExtensionInstallCard } from './BrowserExtensionInstallCard';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useAuth } from '@/hooks/useAuth';
import { handleError, showError, showToast } from '@/lib/toast';
import { logger } from '@/lib/logger';
import { supabase } from '@/integrations/supabase/client';
import { findLibraryDuplicates } from '@/lib/libraryPaging';
import { formatVaultPublication } from '@/lib/formatVaultPublication';
import { findRelationshipSuggestions, type RelationshipSuggestion } from '@/lib/relationshipSuggestions';
import { RelationshipSuggestionsList } from './RelationshipSuggestionsList';
import { suggestionKey } from '@/lib/relationshipSuggestions';

interface AddImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vaults: Vault[];
  currentVaultId: string | null;
  onImport?: (publications: Partial<Publication>[], targetVaultId?: string | null) => Promise<string[]>;
  onAddToVaults?: (publicationId: string, vaultIds: string[]) => Promise<void>;
  /** Callback for a single manually-created publication. Falls back to onImport([pub]) if not provided. */
  onManualCreate?: (publication: Partial<Publication>, targetVaultId?: string | null) => Promise<string | null>;
  updatePdfAsset?: (vaultPublicationId: string, url: string | null) => Promise<void>;
}

type FlowTab = 'library' | 'doi' | 'bibtex' | 'manual';

export function AddImportDialog({
  open,
  onOpenChange,
  vaults,
  currentVaultId,
  onImport,
  onAddToVaults,
  onManualCreate,
  updatePdfAsset,
}: AddImportDialogProps) {
  const doiLookupRef = useRef<HTMLDivElement>(null);
  const bibtexParseRef = useRef<HTMLDivElement>(null);
  const importActionGroupRef = useRef<HTMLDivElement>(null);
  const manualActionGroupRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<FlowTab>('library');

  // DOI state
  const [doiInput, setDoiInput] = useState('');
  const [doiLoading, setDoiLoading] = useState(false);

  // BibTeX state
  const [bibtexInput, setBibtexInput] = useState('');

  // Parsed publications (shared between DOI & BibTeX)
  const [parsedPublications, setParsedPublications] = useState<Partial<Publication>[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [duplicateIndices, setDuplicateIndices] = useState<Set<number>>(new Set());

  // Manual entry state
  const [manualForm, setManualForm] = useState<Partial<Publication>>({
    title: '',
    authors: [],
    year: null,
    journal: '',
    volume: '',
    issue: '',
    pages: '',
    doi: '',
    url: '',
    pdf_url: '',
    abstract: '',
    publication_type: 'article',
    notes: '',
    booktitle: '',
    chapter: '',
    edition: '',
    editor: [],
    howpublished: '',
    institution: '',
    number: '',
    organization: '',
    publisher: '',
    school: '',
    series: '',
    type: '',
    eid: '',
    isbn: '',
    issn: '',
    keywords: [],
  });
  const [manualAuthorsInput, setManualAuthorsInput] = useState('');
  const [manualEditorInput, setManualEditorInput] = useState('');
  const [manualKeywordsInput, setManualKeywordsInput] = useState('');
  const [manualDrivePdf, setManualDrivePdf] = useState('');

  // Import options
  const [targetVaultId, setTargetVaultId] = useState<string | null>(currentVaultId);
  const [importing, setImporting] = useState(false);

  const { user } = useAuth();

  // Pre-import relationship scan: check the selected-but-not-yet-imported
  // paper against a chosen target vault's existing papers, before ever
  // committing the import. Replaces the old post-import auto-trigger (which
  // silently did nothing whenever the copy_publication_to_vault RPC failed
  // to leave a resolvable row, among other flow issues) with an explicit,
  // user-initiated action available the moment paper + vault are both known.
  //
  // The paper doesn't exist in `publications` yet, so suggestions are keyed
  // by a placeholder id (its DOI) instead of a real publication id. Approved
  // suggestions are staged locally, not persisted -- handleImport reconciles
  // the placeholder to the real vault_publications id once the import
  // actually completes, then inserts them for real.
  const [ephemeralSuggestions, setEphemeralSuggestions] = useState<RelationshipSuggestion[]>([]);
  const [stagedRelations, setStagedRelations] = useState<RelationshipSuggestion[]>([]);
  const [scanningEphemeral, setScanningEphemeral] = useState(false);

  const pendingRelationId = (doi: string) => `__pending__:${doi}`;

  const singleSelectedIndex = selectedIndices.size === 1 ? Array.from(selectedIndices)[0] : null;
  const singleSelectedPub = singleSelectedIndex !== null ? parsedPublications[singleSelectedIndex] : null;

  const resetEphemeralRelationships = () => {
    setEphemeralSuggestions([]);
    setStagedRelations([]);
    setScanningEphemeral(false);
  };

  // A scan is only meaningful for THIS specific paper+vault pairing -- once
  // either changes, stale suggestions/staged approvals no longer apply.
  useEffect(() => {
    resetEphemeralRelationships();
  }, [singleSelectedPub?.doi, targetVaultId]);

  // Reacts to the `open` prop itself, not just this dialog's own "done"
  // button or its Dialog's onOpenChange callback — covers every path that
  // can flip `open` to false (X, Escape, outside click, or a parent closing
  // it through some other route entirely), same as ExistingPaperSelector's
  // own reset-on-close effect. This dialog's DialogContent uses forceMount
  // (stays mounted across opens, only hidden via CSS), so this state must be
  // reset explicitly — never left to a remount.
  useEffect(() => {
    if (!open) resetEphemeralRelationships();
  }, [open]);

  const handleScanEphemeralRelationships = async () => {
    const doi = singleSelectedPub?.doi?.trim();
    if (!doi || !targetVaultId) return;
    setScanningEphemeral(true);
    try {
      const { data: vaultPubsData, error } = await supabase
        .from('vault_publications')
        .select('*')
        .eq('vault_id', targetVaultId);
      if (error) throw error;
      const vaultPublications = (vaultPubsData || []).map(formatVaultPublication);
      const found = await findRelationshipSuggestions(
        { id: pendingRelationId(doi), doi, title: singleSelectedPub?.title ?? '' },
        vaultPublications,
        [],
      );
      setEphemeralSuggestions(found);
    } catch (error) {
      showError('Could not check relationships', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setScanningEphemeral(false);
    }
  };

  // Approving here only stages the suggestion locally -- there's no real
  // vault_publications row for this paper yet to reference, so nothing is
  // written to publication_relations until handleImport resolves the real
  // copy id after the paper is actually imported.
  const handleApproveEphemeralSuggestion = (suggestion: RelationshipSuggestion) => {
    setStagedRelations((prev) => [...prev, suggestion]);
    setEphemeralSuggestions((prev) => prev.filter((s) => suggestionKey(s) !== suggestionKey(suggestion)));
  };

  const handleDismissEphemeralSuggestion = (suggestion: RelationshipSuggestion) => {
    setEphemeralSuggestions((prev) => prev.filter((s) => suggestionKey(s) !== suggestionKey(suggestion)));
  };

  // ─── Helpers ─────────────────────────────────────────────────────────────────

  // Uses the strict preset (title-heavy, 0.9 threshold): the balanced preset factors in
  // authors+year+venue, so any title similarity ≥0.5 alone crosses its 0.75 threshold,
  // false-flagging distinct series papers from the same group/venue/year as duplicates.
  //
  // The library isn't loaded for this (#295): the server finds candidates, papers sharing a DOI,
  // a title word or an author, and findDuplicate scores those (findLibraryDuplicates).
  // If the check fails, the papers can still be imported: unchecked, with a warning.
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const checkForDuplicates = useCallback(async (newPubs: Partial<Publication>[]): Promise<(Publication | null)[]> => {
    setCheckingDuplicates(true);
    try {
      return await findLibraryDuplicates(supabase, newPubs);
    } catch (error) {
      handleError(error, 'checking for duplicates in your library');
      return newPubs.map(() => null);
    } finally {
      setCheckingDuplicates(false);
    }
  }, []);
  const checkForDuplicate = useCallback(
    async (newPub: Partial<Publication>) => (await checkForDuplicates([newPub]))[0],
    [checkForDuplicates],
  );

  // ─── DOI flow ────────────────────────────────────────────────────────────────

  const handleDOILookup = async () => {
    if (!doiInput.trim()) return;
    setDoiLoading(true);
    try {
      const metadata = await fetchDOIMetadata(doiInput);
      const pub: Partial<Publication> = {
        title: metadata.title,
        authors: metadata.authors,
        year: metadata.year,
        journal: metadata.journal,
        volume: metadata.volume,
        issue: metadata.issue,
        pages: metadata.pages,
        doi: metadata.doi,
        url: metadata.url,
        abstract: metadata.abstract,
        publication_type: metadata.type || 'article',
      };
      pub.bibtex_key = generateBibtexKey(pub as Publication);
      const isDuplicate = await checkForDuplicate(pub);
      const newIndex = parsedPublications.length;
      setParsedPublications(prev => [...prev, pub]);
      setSelectedIndices(prev => new Set([...prev, newIndex]));
      if (isDuplicate) {
        setDuplicateIndices(prev => new Set([...prev, newIndex]));
        showToast({ title: 'Possible duplicate found', description: `"${metadata.title}" looks like a paper already in your library. Review the highlighted preview item before importing.`, severity: 'warning', source: doiLookupRef });
      } else {
        showToast({ title: 'DOI resolved ✨', description: metadata.title, source: doiLookupRef });
      }
      setDoiInput('');
    } catch (error) {
      showToast({ title: 'DOI lookup failed', description: (error as Error).message || 'refhub could not resolve that DOI. Check the DOI string or paste a doi.org URL and try again.', severity: 'error', source: doiLookupRef });
    } finally {
      setDoiLoading(false);
    }
  };

  // ─── BibTeX flow ─────────────────────────────────────────────────────────────

  const handleBibtexParse = async () => {
    if (!bibtexInput.trim()) return;
    try {
      const parsedEntries = parseBibtexWithSkipped(bibtexInput);
      const parsed = parsedEntries.map((entry) => entry.publication);
      const skippedNote = describeSkippedFields(parsedEntries);
      if (parsed.length === 0) {
        showToast({ title: 'No BibTeX entries found', description: 'refhub could not find any complete BibTeX records in the pasted text. Check the format and try again.', severity: 'error', source: bibtexParseRef });
        return;
      }
      const startIdx = parsedPublications.length;
      setParsedPublications(prev => [...prev, ...parsed]);
      const newIndices = new Set(selectedIndices);
      const newDuplicates = new Set(duplicateIndices);
      let duplicateCount = 0;
      const duplicates = await checkForDuplicates(parsed);
      parsed.forEach((pub, i) => {
        const idx = startIdx + i;
        newIndices.add(idx);
        if (duplicates[i]) { newDuplicates.add(idx); duplicateCount++; }
      });
      setSelectedIndices(newIndices);
      setDuplicateIndices(newDuplicates);
      setBibtexInput('');
      if (duplicateCount > 0) {
        showToast({ title: `Parsed ${parsed.length} entries`, description: [`${duplicateCount} possible duplicate${duplicateCount === 1 ? '' : 's'} marked in the preview. Review them before importing.`, skippedNote].filter(Boolean).join(' '), severity: 'warning', source: bibtexParseRef });
      } else {
        showToast({ title: `Parsed ${parsed.length} entries ✨`, description: skippedNote || undefined, source: bibtexParseRef });
      }
    } catch (error) {
      showToast({ title: 'BibTeX parse failed', description: (error as Error).message || 'refhub could not parse the BibTeX content. Check for missing braces, commas, or entry types.', severity: 'error', source: bibtexParseRef });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => setBibtexInput(event.target?.result as string);
    reader.readAsText(file);
  };

  // ─── Import parsed ──────────────────────────────────────────────────────────

  const toggleSelection = (index: number) => {
    setSelectedIndices(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index); else next.add(index);
      return next;
    });
  };

  const removePublication = (index: number) => {
    setParsedPublications(prev => prev.filter((_, i) => i !== index));
    const remap = (set: Set<number>) => {
      const next = new Set<number>();
      set.forEach(i => { if (i < index) next.add(i); else if (i > index) next.add(i - 1); });
      return next;
    };
    setSelectedIndices(remap);
    setDuplicateIndices(remap);
  };

  const handleImport = async () => {
    const toImport = parsedPublications
      .filter((_, i) => selectedIndices.has(i))
      .map(pub => { const { vault_id: _vaultId, ...clean } = pub as Partial<Publication> & { vault_id?: string }; return clean; });
    if (toImport.length === 0) {
      showToast({ title: 'No papers selected', description: 'Select at least one parsed paper from the preview before importing.', severity: 'error', source: importActionGroupRef });
      return;
    }
    setImporting(true);
    try {
      if (!onImport) {
        showToast({ title: 'Import is unavailable here', description: 'This dialog was opened without an import handler. Close it and try importing from a vault or the dashboard.', severity: 'error', source: importActionGroupRef });
        return;
      }
      const insertedIds = await onImport(toImport, targetVaultId);
      // Centred: the dialog closes below, taking anything anchored inside it along.
      const targetVault = vaults.find(v => v.id === targetVaultId);
      showToast({ title: `Imported ${insertedIds.length} paper${insertedIds.length === 1 ? '' : 's'} ✨`, description: targetVault ? `Added to ${targetVault.name}` : undefined, source: null });

      // Commit any relationship suggestions staged during the pre-import
      // scan (see handleScanEphemeralRelationships above) — only meaningful
      // for the same single-paper+target-vault pairing the scan itself was
      // restricted to.
      const canonicalPublicationId = insertedIds[0];
      if (toImport.length === 1 && targetVaultId && canonicalPublicationId && stagedRelations.length > 0 && user) {
        try {
          // onImport returns publications.id, not the vault_publications.id
          // the copy actually got via the copy_publication_to_vault RPC —
          // resolve the real copy id first, same as the Library tab's
          // onAddToVaults path.
          const { data: newCopy, error: newCopyError } = await supabase
            .from('vault_publications')
            .select('id')
            .eq('vault_id', targetVaultId)
            .eq('original_publication_id', canonicalPublicationId)
            .maybeSingle();

          if (newCopyError) throw newCopyError;

          if (!newCopy) {
            logger.error('AddImportDialog', 'Could not resolve the vault_publications copy to commit staged relationships', {
              vaultId: targetVaultId,
              canonicalPublicationId,
            });
            showError('Paper imported, but could not save its relationships', "Couldn't find its new vault copy to link against.");
          } else {
            const doi = toImport[0].doi?.trim() ?? '';
            const placeholder = pendingRelationId(doi);
            const rows = stagedRelations.map((s) => ({
              publication_id: s.sourcePublicationId === placeholder ? newCopy.id : s.sourcePublicationId,
              related_publication_id: s.targetPublicationId === placeholder ? newCopy.id : s.targetPublicationId,
              relation_type: 'cites' as const,
              created_by: user.id,
            }));
            const { error: insertError } = await supabase.from('publication_relations').insert(rows);
            if (insertError) {
              logger.error('AddImportDialog', 'Failed to commit staged relationship suggestions after import', insertError);
              showError('Paper imported, but could not save its relationships', insertError.message);
            } else {
              showToast({ title: `Linked ${rows.length} relationship${rows.length === 1 ? '' : 's'} ✨`, source: null });
            }
          }
        } catch (error) {
          showError('Paper imported, but could not save its relationships', error instanceof Error ? error.message : 'Unknown error');
        }
      }

      // Reset
      setParsedPublications([]);
      setSelectedIndices(new Set());
      setDoiInput('');
      setBibtexInput('');
      resetEphemeralRelationships();
      onOpenChange(false);
    } catch (error) {
      showToast({ title: 'Import failed', description: (error as Error).message || 'refhub could not import the selected papers. Nothing was removed from the preview.', severity: 'error', source: importActionGroupRef });
    } finally {
      setImporting(false);
    }
  };

  const selectAll = () => setSelectedIndices(new Set(parsedPublications.map((_, i) => i)));
  const selectNone = () => setSelectedIndices(new Set());

  const orderedPreviewIndices = orderImportPreviewIndices(
    parsedPublications.length,
    duplicateIndices,
  );

  // ─── Manual entry ────────────────────────────────────────────────────────────

  // Fill the manual form's empty fields from its DOI (#308), with the DOI tab's lookup (CrossRef,
  // then OpenAlex, then Semantic Scholar). Never overwrites what's been typed.
  const [manualDoiFilling, setManualDoiFilling] = useState(false);
  const manualDoiFillRef = useRef<HTMLButtonElement>(null);
  const handleManualFillFromDoi = async () => {
    const doi = manualForm.doi?.trim();
    if (!doi) return;
    setManualDoiFilling(true);
    try {
      const metadata = await fetchDOIMetadata(doi);
      const isEmpty = (value: unknown) => value == null || (typeof value === 'string' && value.trim() === '');
      const candidates: Partial<Publication> = {
        title: metadata.title, year: metadata.year, journal: metadata.journal, volume: metadata.volume,
        issue: metadata.issue, pages: metadata.pages, url: metadata.url, abstract: metadata.abstract,
      };
      const patch: Partial<Publication> = {};
      for (const [field, value] of Object.entries(candidates) as [keyof Publication, unknown][]) {
        if (!isEmpty(value) && isEmpty(manualForm[field])) (patch as Record<string, unknown>)[field] = value;
      }
      const filled = Object.keys(patch);
      setManualForm((f) => ({ ...f, ...patch }));
      if (!manualAuthorsInput.trim() && metadata.authors.length > 0) {
        setManualAuthorsInput(metadata.authors.join(', '));
        filled.push('authors');
      }
      const duplicate = await checkForDuplicate({ ...manualForm, ...patch, doi, authors: metadata.authors });
      if (duplicate) {
        showToast({ title: 'Possible duplicate', description: `"${duplicate.title}" looks like this paper, and is already in your library.`, severity: 'warning', source: manualDoiFillRef });
      } else {
        showToast({
          title: filled.length > 0 ? `Filled ${filled.length} field${filled.length === 1 ? '' : 's'} from the DOI` : 'Nothing to fill',
          description: filled.length > 0 ? filled.join(', ') : 'Every field the DOI has is already filled in.',
          source: manualDoiFillRef,
        });
      }
    } catch (error) {
      showToast({ title: 'DOI lookup failed', description: (error as Error).message || 'refhub could not resolve that DOI.', severity: 'error', source: manualDoiFillRef });
    } finally {
      setManualDoiFilling(false);
    }
  };

  const handleManualCreate = async () => {
    if (!manualForm.title?.trim()) {
      showToast({ title: 'Paper title required', description: 'Add a title before creating a manual paper entry.', severity: 'error', source: manualActionGroupRef });
      return;
    }
    setImporting(true);
    try {
      const authors = manualAuthorsInput.split(',').map(a => a.trim()).filter(a => a.length > 0);
      const editor = manualEditorInput.split(',').map(e => e.trim()).filter(e => e.length > 0);
      const keywords = manualKeywordsInput.split(',').map(k => k.trim()).filter(k => k.length > 0);
      const pub = { ...manualForm, authors, editor: editor.length > 0 ? editor : undefined, keywords: keywords.length > 0 ? keywords : undefined };
      let newId: string | null = null;
      if (onManualCreate) {
        newId = await onManualCreate(pub, targetVaultId);
      } else if (onImport) {
        const ids = await onImport([pub], targetVaultId);
        newId = ids?.[0] ?? null;
      }

      if (newId && manualDrivePdf.trim() && updatePdfAsset) {
        await updatePdfAsset(newId, manualDrivePdf.trim());
      }

      showToast({ title: 'Paper created ✨', description: manualForm.title, source: null });
      setManualForm({ title: '', authors: [], year: null, journal: '', doi: '', url: '', pdf_url: '', abstract: '', publication_type: 'article', notes: '', volume: '', issue: '', pages: '', booktitle: '', chapter: '', edition: '', editor: [], howpublished: '', institution: '', number: '', organization: '', publisher: '', school: '', series: '', type: '', eid: '', isbn: '', issn: '', keywords: [] });
      setManualAuthorsInput('');
      setManualEditorInput('');
      setManualKeywordsInput('');
      setManualDrivePdf('');
      onOpenChange(false);
    } catch (error) {
      showToast({ title: 'Could not create paper', description: (error as Error).message || 'refhub could not save the manual paper entry. Your form values are still here.', severity: 'error', source: manualActionGroupRef });
    } finally {
      setImporting(false);
    }
  };

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent forceMount className="dialog-mobile max-w-[100vw] p-0 border-2 bg-card/95 backdrop-blur-xl overflow-hidden flex flex-col gap-0 min-h-0 sm:rounded-2xl sm:h-[85vh] sm:max-h-[85vh] sm:w-[95vw] sm:max-w-4xl data-[state=closed]:hidden">
        <DialogHeader className="p-4 sm:p-6 pb-0">
          <DialogTitle className="text-xl sm:text-2xl font-bold font-mono">
            // add_<span className="text-gradient">papers</span>
          </DialogTitle>
          <DialogDescription className="font-mono text-xs sm:text-sm text-muted-foreground">
            // from_library • doi • bibtex • manual
          </DialogDescription>
        </DialogHeader>

        {/* A bounded flex column, not a scroller itself — the dialog header
            above and (inside each branch below) the tab switcher/search bar
            stay fixed, while only the actual content area scrolls. Each
            branch below is responsible for its own overflow: the library
            tab's own ScrollArea handles its list, everything else gets a
            plain overflow-y-auto on its TabsContent. */}
        <div className="flex-1 min-h-0 overflow-x-hidden flex flex-col">
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as FlowTab)} className="p-4 sm:p-6 pt-4 overflow-x-hidden flex-1 min-h-0 flex flex-col">
            <div className="mb-4 shrink-0">
              <BrowserExtensionInstallCard />
            </div>
            <TabsList className="grid w-full grid-cols-4 mb-4 shrink-0">
              <TooltipProvider delayDuration={200}>
                <Tooltip><TooltipTrigger asChild>
                  <TabsTrigger value="library" className={cn("gap-2 text-xs sm:text-sm font-mono", activeTab === 'library' && "bg-primary text-primary-foreground shadow-md")}>
                    <Library className="w-4 h-4" />
                    <span className="hidden sm:inline">library</span>
                  </TabsTrigger>
                </TooltipTrigger><TooltipContent className="font-mono">search_and_add_existing_papers</TooltipContent></Tooltip>
                <Tooltip><TooltipTrigger asChild>
                  <TabsTrigger value="doi" className={cn("gap-2 text-xs sm:text-sm font-mono", activeTab === 'doi' && "bg-primary text-primary-foreground shadow-md")}>
                    <Link className="w-4 h-4" />
                    <span className="hidden sm:inline">doi</span>
                  </TabsTrigger>
                </TooltipTrigger><TooltipContent>Lookup paper by DOI</TooltipContent></Tooltip>
                <Tooltip><TooltipTrigger asChild>
                  <TabsTrigger value="bibtex" className={cn("gap-2 text-xs sm:text-sm font-mono", activeTab === 'bibtex' && "bg-primary text-primary-foreground shadow-md")}>
                    <FileText className="w-4 h-4" />
                    <span className="hidden sm:inline">bibtex</span>
                  </TabsTrigger>
                </TooltipTrigger><TooltipContent>Paste or upload BibTeX</TooltipContent></Tooltip>
                <Tooltip><TooltipTrigger asChild>
                  <TabsTrigger value="manual" className={cn("gap-2 text-xs sm:text-sm font-mono", activeTab === 'manual' && "bg-primary text-primary-foreground shadow-md")}>
                    <PenLine className="w-4 h-4" />
                    <span className="hidden sm:inline">manual</span>
                  </TabsTrigger>
                </TooltipTrigger><TooltipContent>Create entry by hand</TooltipContent></Tooltip>
              </TooltipProvider>
            </TabsList>

            {/* ─── Library tab ───────────────────────────────────── */}
            <TabsContent value="library" className="space-y-4 flex-1 min-h-0 overflow-hidden flex flex-col">
              <ExistingPaperSelector
                vaults={vaults}
                currentVaultId={currentVaultId}
                onAddToVaults={async (pubId, vaultIds) => {
                  if (onAddToVaults) await onAddToVaults(pubId, vaultIds);
                }}
                onDone={() => onOpenChange(false)}
                open={open}
              />
            </TabsContent>

            {/* ─── DOI tab ───────────────────────────────────────── */}
            <TabsContent value="doi" className="space-y-4 min-w-0 flex-1 min-h-0 overflow-y-auto">
              <div className="space-y-2 min-w-0">
                <Label className="font-semibold font-mono">enter_doi</Label>
                <div ref={doiLookupRef} className="flex w-full flex-col gap-2">
                  <div className="flex flex-col sm:flex-row gap-2 min-w-0">
                    <Input
                      value={doiInput}
                      onChange={(e) => setDoiInput(e.target.value)}
                      placeholder="10.1000/xyz123 or https://doi.org/..."
                      className="font-mono flex-1 text-sm w-full min-w-0"
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleDOILookup(); } }}
                    />
                    <Button onClick={handleDOILookup} disabled={doiLoading || !doiInput.trim()} variant="glow" className="w-full sm:w-auto font-mono">
                      {doiLoading ? <LoadingSpinner size="xs" /> : 'lookup'}
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground font-mono">// supports doi.org URLs, DOI strings, or doi: prefix</p>
              </div>
            </TabsContent>

            {/* ─── BibTeX tab ────────────────────────────────────── */}
            <TabsContent value="bibtex" className="space-y-4 min-w-0 flex-1 min-h-0 overflow-y-auto">
              <div className="space-y-2 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <Label className="font-semibold font-mono">bibtex_content</Label>
                  <Button variant="outline" size="sm" className="gap-2 text-xs sm:text-sm font-mono"
                    onClick={() => document.getElementById('bib-file-input')?.click()}>
                    <Upload className="w-4 h-4" />
                    <span className="hidden sm:inline">upload</span> .bib
                  </Button>
                  <input id="bib-file-input" type="file" accept=".bib,.txt" onChange={handleFileUpload} className="hidden" />
                </div>
                <Textarea value={bibtexInput} onChange={(e) => setBibtexInput(e.target.value)}
                  placeholder={`@article{key,\n  title = {Paper Title},\n  author = {Author Name},\n  year = {2024},\n  ...\n}`}
                  rows={6} className="font-mono text-sm w-full min-w-0" />
                <div ref={bibtexParseRef} className="flex w-full flex-col gap-2">
                  <Button onClick={handleBibtexParse} disabled={!bibtexInput.trim() || checkingDuplicates} variant="glow" className="w-full font-mono">
                    {checkingDuplicates ? <><LoadingSpinner size="xs" className="mr-2" />checking_duplicates...</> : 'parse_bibtex'}
                  </Button>
                </div>
              </div>
            </TabsContent>

            {/* ─── Manual entry tab ──────────────────────────────── */}
            <TabsContent value="manual" className="space-y-4 min-w-0 flex-1 min-h-0 overflow-y-auto">
              <div className="grid gap-4">
                {/* Title */}
                <div className="space-y-2">
                  <Label className="font-semibold font-mono">title *</Label>
                  <Input value={manualForm.title || ''} onChange={(e) => setManualForm(f => ({ ...f, title: e.target.value }))}
                    placeholder="Paper title" className="font-mono text-sm" />
                </div>
                {/* Authors */}
                <div className="space-y-2">
                  <Label className="font-semibold font-mono">authors <span className="text-muted-foreground text-xs">(comma-separated)</span></Label>
                  <Input value={manualAuthorsInput} onChange={(e) => setManualAuthorsInput(e.target.value)}
                    placeholder="Author 1, Author 2, ..." className="font-mono text-sm" />
                </div>
                {/* Year + Type */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">year</Label>
                    <Input type="number" value={manualForm.year ?? ''} onChange={(e) => setManualForm(f => ({ ...f, year: e.target.value ? parseInt(e.target.value) : null }))}
                      placeholder="2024" className="font-mono text-sm" />
                  </div>
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">type</Label>
                    <Select value={manualForm.publication_type || 'article'} onValueChange={(v) => setManualForm(f => ({ ...f, publication_type: v }))}>
                      <SelectTrigger className="text-sm font-mono"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {PUBLICATION_TYPES.map(pt => <SelectItem key={pt.value} value={pt.value}>{pt.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {/* Journal / venue */}
                <div className="space-y-2">
                  <Label className="font-semibold font-mono">journal / venue</Label>
                  <Input value={manualForm.journal || ''} onChange={(e) => setManualForm(f => ({ ...f, journal: e.target.value }))}
                    placeholder="Journal name" className="font-mono text-sm" />
                </div>
                {/* Volume / Issue / Pages */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">volume</Label>
                    <Input value={manualForm.volume || ''} onChange={(e) => setManualForm(f => ({ ...f, volume: e.target.value }))}
                      placeholder="12" className="font-mono text-sm" />
                  </div>
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">issue</Label>
                    <Input value={manualForm.issue || ''} onChange={(e) => setManualForm(f => ({ ...f, issue: e.target.value }))}
                      placeholder="3" className="font-mono text-sm" />
                  </div>
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">pages</Label>
                    <Input value={manualForm.pages || ''} onChange={(e) => setManualForm(f => ({ ...f, pages: e.target.value }))}
                      placeholder="1-10" className="font-mono text-sm" />
                  </div>
                </div>
                {/* DOI + URL */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">doi</Label>
                    <div className="flex gap-2">
                      <Input value={manualForm.doi || ''} onChange={(e) => setManualForm(f => ({ ...f, doi: e.target.value }))}
                        onKeyDown={(e) => { if (e.key === 'Enter' && manualForm.doi?.trim()) { e.preventDefault(); void handleManualFillFromDoi(); } }}
                        aria-label="manual doi" placeholder="10.xxxx/..." className="font-mono text-sm" />
                      <Button ref={manualDoiFillRef} type="button" variant="outline" onClick={() => void handleManualFillFromDoi()}
                        disabled={manualDoiFilling || !manualForm.doi?.trim()} title="Fill the empty fields from this DOI" className="font-mono text-xs shrink-0">
                        {manualDoiFilling ? 'filling...' : 'fill_from_doi'}
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">url</Label>
                    <Input value={manualForm.url || ''} onChange={(e) => setManualForm(f => ({ ...f, url: e.target.value }))}
                      placeholder="https://..." className="font-mono text-sm" />
                  </div>
                </div>
                {/* Publisher PDF */}
                <div className="space-y-2">
                  <Label className="font-semibold font-mono">publisher_pdf</Label>
                  <Input
                    value={manualForm.pdf_url || ''}
                    onChange={(e) => setManualForm(f => ({ ...f, pdf_url: e.target.value }))}
                    placeholder="link_to_pdf"
                    className="font-mono text-sm"
                  />
                </div>
                {/* Drive PDF */}
                <div className="space-y-2">
                  <Label className="font-semibold font-mono">drive_pdf</Label>
                  <Input
                    value={manualDrivePdf}
                    onChange={(e) => setManualDrivePdf(e.target.value)}
                    placeholder="https://drive.google.com/file/d/..."
                    className="font-mono text-sm"
                  />
                </div>
                {/* Abstract */}
                <div className="space-y-2">
                  <Label className="font-semibold font-mono">abstract</Label>
                  <Textarea value={manualForm.abstract || ''} onChange={(e) => setManualForm(f => ({ ...f, abstract: e.target.value }))}
                    placeholder="Paper abstract..." rows={3} className="font-mono text-sm" />
                </div>

                {/* ─── Publication type-dependent fields ──────────── */}

                {/* Editor (books, collections, proceedings) */}
                {['book', 'inbook', 'incollection', 'proceedings'].includes(manualForm.publication_type || '') && (
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">editor <span className="text-muted-foreground text-xs">(comma-separated)</span></Label>
                    <Input value={manualEditorInput} onChange={(e) => setManualEditorInput(e.target.value)}
                      placeholder="Editor 1, Editor 2, ..." className="font-mono text-sm" />
                  </div>
                )}

                {/* Publisher (books, proceedings, manuals) */}
                {['book', 'booklet', 'inbook', 'incollection', 'proceedings', 'manual'].includes(manualForm.publication_type || '') && (
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">publisher</Label>
                    <Input value={manualForm.publisher || ''} onChange={(e) => setManualForm(f => ({ ...f, publisher: e.target.value }))}
                      placeholder="publisher_name" className="font-mono text-sm" />
                  </div>
                )}

                {/* Booktitle (inbook, incollection, inproceedings) */}
                {['inbook', 'incollection', 'inproceedings', 'conference'].includes(manualForm.publication_type || '') && (
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">booktitle</Label>
                    <Input value={manualForm.booktitle || ''} onChange={(e) => setManualForm(f => ({ ...f, booktitle: e.target.value }))}
                      placeholder="title_of_book_or_proceedings" className="font-mono text-sm" />
                  </div>
                )}

                {/* Series (books, inbooks, proceedings) */}
                {['book', 'inbook', 'incollection', 'proceedings'].includes(manualForm.publication_type || '') && (
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">series</Label>
                    <Input value={manualForm.series || ''} onChange={(e) => setManualForm(f => ({ ...f, series: e.target.value }))}
                      placeholder="series_name" className="font-mono text-sm" />
                  </div>
                )}

                {/* Edition (books, manuals) */}
                {['book', 'inbook', 'manual'].includes(manualForm.publication_type || '') && (
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">edition</Label>
                    <Input value={manualForm.edition || ''} onChange={(e) => setManualForm(f => ({ ...f, edition: e.target.value }))}
                      placeholder="Second, Third, etc." className="font-mono text-sm" />
                  </div>
                )}

                {/* Chapter (inbook) */}
                {manualForm.publication_type === 'inbook' && (
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">chapter</Label>
                    <Input value={manualForm.chapter || ''} onChange={(e) => setManualForm(f => ({ ...f, chapter: e.target.value }))}
                      placeholder="3" className="font-mono text-sm" />
                  </div>
                )}

                {/* School (theses) */}
                {['mastersthesis', 'phdthesis'].includes(manualForm.publication_type || '') && (
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">school</Label>
                    <Input value={manualForm.school || ''} onChange={(e) => setManualForm(f => ({ ...f, school: e.target.value }))}
                      placeholder="university_name" className="font-mono text-sm" />
                  </div>
                )}

                {/* Institution (techreport) */}
                {manualForm.publication_type === 'techreport' && (
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">institution</Label>
                    <Input value={manualForm.institution || ''} onChange={(e) => setManualForm(f => ({ ...f, institution: e.target.value }))}
                      placeholder="institution_name" className="font-mono text-sm" />
                  </div>
                )}

                {/* Organization (manuals, proceedings) */}
                {['manual', 'proceedings'].includes(manualForm.publication_type || '') && (
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">organization</Label>
                    <Input value={manualForm.organization || ''} onChange={(e) => setManualForm(f => ({ ...f, organization: e.target.value }))}
                      placeholder="organization_name" className="font-mono text-sm" />
                  </div>
                )}

                {/* How Published (booklet, misc) */}
                {['booklet', 'misc'].includes(manualForm.publication_type || '') && (
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">howpublished</Label>
                    <Input value={manualForm.howpublished || ''} onChange={(e) => setManualForm(f => ({ ...f, howpublished: e.target.value }))}
                      placeholder="how_it_was_published" className="font-mono text-sm" />
                  </div>
                )}

                {/* Type field (theses, techreport) */}
                {['mastersthesis', 'phdthesis', 'techreport'].includes(manualForm.publication_type || '') && (
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">type <span className="text-muted-foreground text-xs">(e.g., PhD_dissertation)</span></Label>
                    <Input value={manualForm.type || ''} onChange={(e) => setManualForm(f => ({ ...f, type: e.target.value }))}
                      placeholder="type_description" className="font-mono text-sm" />
                  </div>
                )}

                {/* ISBN (books) */}
                {['book', 'inbook', 'incollection', 'proceedings', 'manual'].includes(manualForm.publication_type || '') && (
                  <div className="space-y-2">
                    <Label className="font-semibold font-mono">isbn</Label>
                    <Input value={manualForm.isbn || ''} onChange={(e) => setManualForm(f => ({ ...f, isbn: e.target.value }))}
                      placeholder="978-3-16-148410-0" className="font-mono text-sm" />
                  </div>
                )}

                {/* ISSN + EID (articles) */}
                {manualForm.publication_type === 'article' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="font-semibold font-mono">issn</Label>
                      <Input value={manualForm.issn || ''} onChange={(e) => setManualForm(f => ({ ...f, issn: e.target.value }))}
                        placeholder="1234-5678" className="font-mono text-sm" />
                    </div>
                    <div className="space-y-2">
                      <Label className="font-semibold font-mono">eid</Label>
                      <Input value={manualForm.eid || ''} onChange={(e) => setManualForm(f => ({ ...f, eid: e.target.value }))}
                        placeholder="electronic_id" className="font-mono text-sm" />
                    </div>
                  </div>
                )}

                {/* Keywords */}
                <div className="space-y-2">
                  <Label className="font-semibold font-mono">keywords <span className="text-muted-foreground text-xs">(comma-separated)</span></Label>
                  <Input value={manualKeywordsInput} onChange={(e) => setManualKeywordsInput(e.target.value)}
                    placeholder="machine_learning, neural_networks, ..." className="font-mono text-sm" />
                </div>

                {/* Notes */}
                <div className="space-y-2">
                  <Label className="font-semibold font-mono">notes</Label>
                  <Textarea value={manualForm.notes || ''} onChange={(e) => setManualForm(f => ({ ...f, notes: e.target.value }))}
                    placeholder="Additional notes..." rows={2} className="font-mono text-sm" />
                </div>
              </div>

              {/* Vault selector for manual */}
              <div className="space-y-2">
                <Label className="font-semibold text-sm font-mono">add_to_vault</Label>
                <Select value={targetVaultId || 'none'} onValueChange={(v) => setTargetVaultId(v === 'none' ? null : v)}>
                  <SelectTrigger className="text-sm"><SelectValue placeholder="select_vault" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">no_vault</SelectItem>
                    {vaults.map(vault => (
                      <SelectItem key={vault.id} value={vault.id}>
                        <div className="flex items-center gap-2">
                          <div className="w-3 h-3 rounded-md" style={{ backgroundColor: vault.color }} />
                          {vault.name}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div ref={manualActionGroupRef} className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-4 border-t border-border">
                <Button variant="outline" onClick={() => onOpenChange(false)} className="w-full sm:w-auto font-mono">cancel</Button>
                <div className="flex w-full flex-col gap-2 sm:w-auto">
                  <Button variant="glow" onClick={handleManualCreate} disabled={importing || !manualForm.title?.trim()} className="w-full sm:w-auto font-mono">
                    {importing ? <><LoadingSpinner size="xs" className="mr-2" />creating...</> : 'create_paper'}
                  </Button>
                </div>
              </div>
            </TabsContent>
          </Tabs>

          {/* ─── Parsed publications list (shared DOI + BibTeX) ───── */}
          {parsedPublications.length > 0 && (activeTab === 'doi' || activeTab === 'bibtex') && (
            <div className="px-4 sm:px-6 pb-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <Label className="font-semibold text-sm font-mono">
                  parsed ({selectedIndices.size}/{parsedPublications.length})
                </Label>
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={selectAll} className="text-xs px-2 font-mono">all</Button>
                  <Button variant="ghost" size="sm" onClick={selectNone} className="text-xs px-2 font-mono">none</Button>
                </div>
              </div>

              {duplicateIndices.size > 0 && (
                <div className="bg-orange-500/10 border border-orange-500/30 rounded-md px-3 py-2">
                  <p className="text-xs font-mono text-orange-600 dark:text-orange-400">
                    <span className="text-orange-500 font-bold">&gt;&gt;</span> warning: {duplicateIndices.size} duplicate{duplicateIndices.size > 1 ? 's' : ''} detected
                  </p>
                </div>
              )}

              <div className="border-2 rounded-lg max-h-40 overflow-y-auto">
                <div className="p-2 space-y-2">
                  {orderedPreviewIndices.map((index) => {
                    const pub = parsedPublications[index];
                    const isDuplicate = duplicateIndices.has(index);
                    return (
                      <div key={index}
                        className={`relative flex items-start gap-2 sm:gap-3 p-2 sm:p-3 rounded-lg border transition-colors cursor-pointer ${
                          isDuplicate ? 'bg-orange-500/10 border-orange-500/50'
                          : selectedIndices.has(index) ? 'bg-primary/10 border-primary/50'
                          : 'bg-muted/30 border-transparent hover:border-border'
                        }`}
                        onClick={() => toggleSelection(index)}
                      >
                        {isDuplicate && (
                          <span className="absolute -top-2 left-10 text-[12px] px-2 py-0 rounded bg-orange-500 text-white font-mono font-bold shadow-md z-10">DUPE</span>
                        )}
                        <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 mt-0.5 ${
                          selectedIndices.has(index) ? 'bg-primary border-primary' : 'border-muted-foreground'
                        }`}>
                          {selectedIndices.has(index) && <Check className="w-3 h-3 text-primary-foreground" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-xs sm:text-sm line-clamp-2">{pub.title || 'Untitled'}</p>
                          <p className="text-xs text-muted-foreground font-mono truncate">
                            {pub.authors?.slice(0, 2).join(', ')}{pub.authors && pub.authors.length > 2 ? '...' : ''} • {pub.year || 'n.d.'}
                          </p>
                        </div>
                        <Button variant="ghost" size="icon" className="flex-shrink-0 h-6 w-6 text-muted-foreground hover:text-destructive"
                          onClick={(e) => { e.stopPropagation(); removePublication(index); }}>
                          <X className="w-4 h-4" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Import options */}
              <div className="space-y-2">
                <Label className="font-semibold text-sm font-mono">import_to_vault</Label>
                <Select value={targetVaultId || 'none'} onValueChange={(v) => setTargetVaultId(v === 'none' ? null : v)}>
                  <SelectTrigger className="text-sm"><SelectValue placeholder="select_vault" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">no_vault</SelectItem>
                    {vaults.map(vault => (
                      <SelectItem key={vault.id} value={vault.id}>
                        <div className="flex items-center gap-2">
                          <div className="w-3 h-3 rounded-md" style={{ backgroundColor: vault.color }} />
                          {vault.name}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Pre-import relationship scan — only meaningful for a single
                  selected paper with a DOI and a chosen target vault; a
                  genuine multi-paper batch stays out of scope, matching the
                  scan's own single-paper restriction. */}
              {singleSelectedPub?.doi?.trim() && targetVaultId && (
                <div className="space-y-2 rounded-lg border border-dashed border-border p-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-xs text-muted-foreground font-mono">
                      // scan_for_relationships
                      {stagedRelations.length > 0 && ` (${stagedRelations.length} staged)`}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs font-mono"
                      disabled={scanningEphemeral}
                      onClick={handleScanEphemeralRelationships}
                    >
                      {scanningEphemeral ? <LoadingSpinner size="xs" /> : 'scan'}
                    </Button>
                  </div>
                  {ephemeralSuggestions.length > 0 && (
                    <RelationshipSuggestionsList
                      suggestions={ephemeralSuggestions}
                      approvingKey={null}
                      onApprove={handleApproveEphemeralSuggestion}
                      onDismiss={handleDismissEphemeralSuggestion}
                    />
                  )}
                  {stagedRelations.length > 0 && (
                    <p className="text-[10px] text-muted-foreground font-mono">
                      // will link {stagedRelations.length} relationship{stagedRelations.length === 1 ? '' : 's'} once imported
                    </p>
                  )}
                </div>
              )}

              {/* Import button */}
              <div ref={importActionGroupRef} className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 pt-4 border-t-2 border-border">
                <Button variant="outline" onClick={() => onOpenChange(false)} className="w-full sm:w-auto font-mono">cancel</Button>
                <div className="flex w-full flex-col gap-2 sm:w-auto">
                  <Button variant="glow" onClick={handleImport} disabled={importing || selectedIndices.size === 0} className="w-full sm:w-auto font-mono">
                    {importing ? <><LoadingSpinner size="xs" className="mr-2" />importing...</> : `import_${selectedIndices.size}_paper${selectedIndices.size !== 1 ? 's' : ''}`}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
