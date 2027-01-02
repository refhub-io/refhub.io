import { useRef, useState, useMemo } from 'react';
import { Publication, Tag, PublicationTag } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Download, FileText, Copy, Check, BookOpen, Table } from 'lucide-react';
import { publicationToBibtex, downloadBibtex, BibtexField } from '@/lib/bibtex';
import { formatAPA, formatMultipleAPA, formatCSV, getCsvRows, buildTagKeywords, downloadTextFile, CsvField, ALL_CSV_FIELDS } from '@/lib/export';
import { useDialogKeyboardContext } from '@/hooks/useKeyboardNavigation';
import { KbdHint } from '@/components/ui/KbdHint';
import { showToast } from '@/lib/toast';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';

interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  publications: Publication[];
  vaultName?: string;
  tags?: Tag[];
  publicationTags?: PublicationTag[];
}

const BIBTEX_FIELDS: { key: BibtexField; label: string; description: string }[] = [
  { key: 'title', label: 'title', description: 'publication title' },
  { key: 'author', label: 'authors', description: 'author names' },
  { key: 'year', label: 'year', description: 'publication year' },
  { key: 'journal', label: 'journal', description: 'journal or conference' },
  { key: 'volume', label: 'volume', description: 'volume number' },
  { key: 'number', label: 'issue', description: 'issue or number' },
  { key: 'pages', label: 'pages', description: 'page range' },
  { key: 'doi', label: 'doi', description: 'digital object identifier' },
  { key: 'url', label: 'url', description: 'web address' },
  { key: 'abstract', label: 'abstract', description: 'paper abstract' },
];

const DEFAULT_SELECTED: BibtexField[] = ['title', 'author', 'year', 'journal', 'doi'];

const CSV_PREVIEW_ROW_LIMIT = 5;
const BIBTEX_PREVIEW_ENTRY_LIMIT = 3;

const CSV_FIELDS: { key: CsvField; label: string; description: string }[] = [
  { key: 'title', label: 'title', description: 'publication title' },
  { key: 'authors', label: 'authors', description: 'author names' },
  { key: 'year', label: 'year', description: 'publication year' },
  { key: 'venue', label: 'venue', description: 'journal or conference' },
  { key: 'doi', label: 'doi', description: 'digital object identifier' },
  { key: 'url', label: 'url', description: 'web address' },
  { key: 'abstract', label: 'abstract', description: 'paper abstract' },
  { key: 'tags', label: 'tags', description: 'hierarchical tag path' },
  { key: 'notes', label: 'notes', description: 'your notes' },
];

type ExportFormat = 'bibtex' | 'apa' | 'csv';

/**
 * UTF-8 byte order mark. Excel on Windows ignores the MIME charset of a
 * downloaded .csv and falls back to the system codepage, mangling diacritics
 * (Müller, Zaïdi, Łukasiewicz). Prepending the BOM forces UTF-8 detection.
 * Intentionally applied only to the download path — `formatCSV` stays BOM-free
 * so the <pre> preview and copy-to-clipboard output are not polluted.
 */
const CSV_BOM = '\uFEFF';

export function ExportDialog({
  open,
  onOpenChange,
  publications,
  vaultName,
  tags,
  publicationTags,
}: ExportDialogProps) {
  const footerActionGroupRef = useRef<HTMLDivElement>(null);
  const [selectedFields, setSelectedFields] = useState<BibtexField[]>(DEFAULT_SELECTED);
  const [selectedCsvFields, setSelectedCsvFields] = useState<CsvField[]>(ALL_CSV_FIELDS);
  const [format, setFormat] = useState<ExportFormat>('bibtex');
  const [includeHierarchicalTags, setIncludeHierarchicalTags] = useState(false);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [copied, setCopied] = useState(false);

  // Push/pop keyboard context when export dialog opens/closes
  useDialogKeyboardContext(open, 'export');

  const toggleField = (field: BibtexField) => {
    setSelectedFields(prev =>
      prev.includes(field)
        ? prev.filter(f => f !== field)
        : [...prev, field]
    );
  };

  const selectAll = () => {
    setSelectedFields(BIBTEX_FIELDS.map(f => f.key));
  };

  const selectNone = () => {
    setSelectedFields([]);
  };

  const toggleCsvField = (field: CsvField) => {
    setSelectedCsvFields(prev =>
      prev.includes(field)
        ? prev.filter(f => f !== field)
        : [...prev, field]
    );
  };

  const selectAllCsv = () => {
    setSelectedCsvFields(CSV_FIELDS.map(f => f.key));
  };

  const selectNoneCsv = () => {
    setSelectedCsvFields([]);
  };

  // Pre-indexed publicationTags -> tagIds, built once rather than re-filtering
  // the full array per publication (was O(publications × publicationTags)).
  const tagIdsByPublicationId = useMemo(() => {
    if (!publicationTags) return undefined;
    const map = new Map<string, string[]>();
    const addTo = (key: string | null | undefined, tagId: string) => {
      if (!key) return;
      const list = map.get(key);
      if (list) list.push(tagId);
      else map.set(key, [tagId]);
    };
    for (const pt of publicationTags) {
      addTo(pt.publication_id, pt.tag_id);
      addTo(pt.vault_publication_id, pt.tag_id);
    }
    return map;
  }, [publicationTags]);

  // One paper's entry, with the chosen fields, tags-as-keywords and notes options applied.
  const buildBibtexEntry = (pub: Publication): string => {
    let entry = publicationToBibtex(pub, selectedFields);

    // Inject hierarchical tags as keywords if enabled
    if (includeHierarchicalTags && tags && tagIdsByPublicationId) {
      const pubTagIds = tagIdsByPublicationId.get(pub.id) ?? [];
      const keywords = buildTagKeywords(pubTagIds, tags);
      if (keywords) {
        // Insert keywords before closing brace
        entry = entry.replace(/\n\}$/, `,\n  keywords = {${keywords}}\n}`);
      }
    }

    // Inject notes if enabled
    if (includeNotes && pub.notes) {
      const sanitizedNotes = pub.notes.replace(/[{}]/g, '');
      entry = entry.replace(/\n\}$/, `,\n  note = {${sanitizedNotes}}\n}`);
    }

    return entry;
  };
  const buildBibtexContent = (): string => publications.map(buildBibtexEntry).join('\n\n');
  const bibtexPreview = publications.slice(0, BIBTEX_PREVIEW_ENTRY_LIMIT).map(buildBibtexEntry).join('\n\n');

  // APA preview text
  const apaContent = useMemo(() => {
    return formatMultipleAPA(publications);
  }, [publications]);

  // Tag label lookup, shared by CSV export
  const tagsByPublicationId = useMemo(() => {
    if (!tags || !tagIdsByPublicationId) return undefined;
    const map: Record<string, string> = {};
    for (const pub of publications) {
      const pubTagIds = tagIdsByPublicationId.get(pub.id) ?? [];
      const label = buildTagKeywords(pubTagIds, tags);
      if (label) map[pub.id] = label;
    }
    return map;
  }, [publications, tags, tagIdsByPublicationId]);

  const csvContent = useMemo(
    () => formatCSV(publications, selectedCsvFields, tagsByPublicationId),
    [publications, selectedCsvFields, tagsByPublicationId]
  );

  // Preview only ever shows a handful of rows as a readable table -- the raw
  // CSV text (with its escaping/quoting) is what actually gets copied/downloaded.
  const csvPreviewRows = useMemo(
    () => getCsvRows(publications.slice(0, CSV_PREVIEW_ROW_LIMIT), selectedCsvFields, tagsByPublicationId),
    [publications, selectedCsvFields, tagsByPublicationId]
  );

  const handleBibtexExport = () => {
    if (publications.length === 0 || selectedFields.length === 0) return;

    const filename = vaultName
      ? `${vaultName.toLowerCase().replace(/\s+/g, '-')}.bib`
      : 'references.bib';

    const content = buildBibtexContent();
    downloadBibtex(content, filename);
  };

  const handleAPAExport = () => {
    if (publications.length === 0) return;

    const filename = vaultName
      ? `${vaultName.toLowerCase().replace(/\s+/g, '-')}-apa.txt`
      : 'references-apa.txt';

    downloadTextFile(apaContent, filename);
  };

  const handleCSVExport = () => {
    if (publications.length === 0 || selectedCsvFields.length === 0) return;

    const filename = vaultName
      ? `${vaultName.toLowerCase().replace(/\s+/g, '-')}.csv`
      : 'references.csv';

    downloadTextFile(CSV_BOM + csvContent, filename, 'text/csv;charset=utf-8');
  };

  const isFieldSelectionEmpty =
    (format === 'bibtex' && selectedFields.length === 0) ||
    (format === 'csv' && selectedCsvFields.length === 0);

  const handleCopyToClipboard = async () => {
    const content = format === 'bibtex' ? buildBibtexContent() : format === 'apa' ? apaContent : csvContent;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      showToast({ title: 'Copied to clipboard', source: footerActionGroupRef });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast({
        title: 'Copy failed',
        description: 'refhub could not copy the export to your clipboard. Download the file instead, or allow clipboard access and try again.',
        severity: 'error',
        source: footerActionGroupRef,
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[100vw] max-w-[100vw] max-h-[100dvh] sm:rounded-2xl sm:w-[95vw] sm:max-w-lg sm:max-h-[90vh] flex flex-col overflow-hidden border-2 bg-card/95 backdrop-blur-xl p-0">
        <DialogHeader className="px-4 sm:px-6 pt-[max(env(safe-area-inset-top),1rem)] sm:pt-6 pb-3 sm:pb-4 shrink-0">
          <DialogTitle className="flex items-center gap-2 font-mono text-xl sm:text-2xl font-bold">
            // export_references
            <KbdHint shortcut="Ctrl+E" className="ml-auto" size="sm" />
          </DialogTitle>
        </DialogHeader>

        <div className="min-h-0 overflow-y-auto overflow-x-hidden px-4 sm:px-6 pb-4 sm:pb-6 space-y-3 sm:space-y-4 min-w-0">
          <BibbiReaction mood="import-export" size="lg" className="mx-auto flex" />
          <div className="flex items-center justify-between min-w-0">
            <p className="text-xs sm:text-sm text-muted-foreground font-mono">
              // exporting <span className="font-semibold text-foreground">{publications.length}</span> publication{publications.length !== 1 ? 's' : ''}
              {vaultName && <span> from <span className="font-semibold text-foreground truncate">{vaultName}</span></span>}
            </p>
          </div>

          <Tabs
            value={format}
            onValueChange={(v) => setFormat(v as ExportFormat)}
            className="min-h-0 flex flex-col"
          >
            <TabsList className="grid w-full grid-cols-3 font-mono">
              <TabsTrigger value="bibtex" className="gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                bibtex
              </TabsTrigger>
              <TabsTrigger value="apa" className="gap-1.5">
                <BookOpen className="w-3.5 h-3.5" />
                apa
              </TabsTrigger>
              <TabsTrigger value="csv" className="gap-1.5">
                <Table className="w-3.5 h-3.5" />
                csv
              </TabsTrigger>
            </TabsList>

            {/* BibTeX tab */}
            <TabsContent value="bibtex" className="space-y-3 sm:space-y-4 mt-3 sm:mt-4">
              <div className="space-y-2 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs sm:text-sm font-medium font-mono">select fields to include:</Label>
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" onClick={selectAll} className="text-xs h-7 px-2 font-mono">
                      all
                    </Button>
                    <Button variant="ghost" size="sm" onClick={selectNone} className="text-xs h-7 px-2 font-mono">
                      none
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 p-3 bg-muted/50 rounded-lg border border-border min-w-0">
                  {BIBTEX_FIELDS.map(field => (
                    <label
                      key={field.key}
                      className="flex items-center gap-2 p-2 rounded-md hover:bg-muted cursor-pointer transition-colors min-w-0"
                    >
                      <Checkbox
                        checked={selectedFields.includes(field.key)}
                        onCheckedChange={() => toggleField(field.key)}
                        className="shrink-0"
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="text-sm font-medium">{field.label}</span>
                        <span className="text-xs text-muted-foreground">{field.description}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* BibTeX-specific options */}
              <div className="space-y-2 p-3 bg-muted/50 rounded-lg border border-border">
                <Label className="text-xs font-medium font-mono block mb-2">options:</Label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={includeHierarchicalTags}
                    onCheckedChange={(checked) => setIncludeHierarchicalTags(checked === true)}
                    disabled={!tags || !publicationTags}
                  />
                  <span className="text-sm">include hierarchical tags as keywords</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={includeNotes}
                    onCheckedChange={(checked) => setIncludeNotes(checked === true)}
                  />
                  <span className="text-sm">include notes</span>
                </label>
              </div>

              {selectedFields.length === 0 ? (
                <p className="text-sm text-destructive text-center font-mono">
                  // please select at least one field
                </p>
              ) : (
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs sm:text-sm font-medium font-mono">preview:</Label>
                    <span className="text-xs text-muted-foreground font-mono">
                      {`// ${Math.min(BIBTEX_PREVIEW_ENTRY_LIMIT, publications.length)} of ${publications.length} ${publications.length === 1 ? 'entry' : 'entries'}`}
                    </span>
                  </div>
                  <pre
                    data-testid="bibtex-preview"
                    className="max-h-[30dvh] sm:max-h-[28vh] overflow-auto border rounded-lg bg-muted/30 p-3 font-mono text-xs leading-relaxed whitespace-pre"
                  >
                    {bibtexPreview}
                  </pre>
                </div>
              )}
            </TabsContent>

            {/* APA tab */}
            <TabsContent value="apa" className="space-y-3 mt-3 sm:mt-4">
              <Label className="text-xs sm:text-sm font-medium font-mono">preview:</Label>
              <div className="max-h-[45dvh] sm:max-h-[40vh] overflow-y-auto border rounded-lg bg-muted/30 p-3">
                <div className="space-y-3 font-mono text-sm leading-relaxed">
                  {publications.map((pub) => (
                    <p key={pub.id} className="break-words" style={{ textIndent: '-2em', paddingLeft: '2em' }}>
                      {formatAPA(pub)}
                    </p>
                  ))}
                </div>
              </div>
              <p className="text-xs text-muted-foreground font-mono">
                // APA 7th edition style — ready for copy/paste
              </p>
            </TabsContent>

            {/* CSV tab */}
            <TabsContent value="csv" className="space-y-3 sm:space-y-4 mt-3 sm:mt-4">
              <div className="space-y-2 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs sm:text-sm font-medium font-mono">select fields to include:</Label>
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" onClick={selectAllCsv} className="text-xs h-7 px-2 font-mono">
                      all
                    </Button>
                    <Button variant="ghost" size="sm" onClick={selectNoneCsv} className="text-xs h-7 px-2 font-mono">
                      none
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 p-3 bg-muted/50 rounded-lg border border-border min-w-0">
                  {CSV_FIELDS.map(field => (
                    <label
                      key={field.key}
                      className="flex items-center gap-2 p-2 rounded-md hover:bg-muted cursor-pointer transition-colors min-w-0"
                    >
                      <Checkbox
                        checked={selectedCsvFields.includes(field.key)}
                        onCheckedChange={() => toggleCsvField(field.key)}
                        className="shrink-0"
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="text-sm font-medium">{field.label}</span>
                        <span className="text-xs text-muted-foreground">{field.description}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {selectedCsvFields.length === 0 ? (
                <p className="text-sm text-destructive text-center font-mono">
                  // please select at least one field
                </p>
              ) : (
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs sm:text-sm font-medium font-mono">preview:</Label>
                    <span className="text-xs text-muted-foreground font-mono">
                      {`// ${Math.min(CSV_PREVIEW_ROW_LIMIT, publications.length)} of ${publications.length} rows`}
                    </span>
                  </div>
                  {/*
                    Plain scrollable div, not <ScrollArea>: ScrollArea only ships a
                    vertical scrollbar by default, and the table previously had
                    `w-full`, which let the browser satisfy that width by shrinking
                    + ellipsis-truncating columns instead of ever overflowing --
                    so extra columns just got clipped with no way to reach them.
                    Dropping `w-full` lets the table size to its natural content
                    width so this container's overflow-auto has something to
                    actually scroll.
                  */}
                  <div className="max-h-[30vh] overflow-auto border rounded-lg bg-muted/30">
                    <table className="text-xs font-mono border-collapse">
                      <thead>
                        <tr className="border-b border-border">
                          {csvPreviewRows.columns.map(column => (
                            <th key={column} className="text-left font-semibold px-3 py-2 whitespace-nowrap">
                              {column}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {csvPreviewRows.rows.map((row, rowIndex) => (
                          <tr key={rowIndex} className="border-b border-border/50 last:border-0">
                            {row.map((cell, cellIndex) => (
                              <td
                                key={cellIndex}
                                title={cell || undefined}
                                className="px-3 py-2 max-w-[220px] truncate align-top text-muted-foreground"
                              >
                                {cell || '—'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>

        <div ref={footerActionGroupRef} className="flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2 shrink-0 px-4 sm:px-6 pb-[max(env(safe-area-inset-bottom),1rem)] sm:pb-6 pt-4 border-t gap-3">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="font-mono w-full sm:w-auto">
            cancel
          </Button>
          <div className="flex w-full flex-col gap-2 sm:w-auto">
            <Button
              variant="outline"
              onClick={handleCopyToClipboard}
              disabled={isFieldSelectionEmpty || publications.length === 0}
              className="gap-2 font-mono w-full sm:w-auto"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'copied!' : 'copy'}
            </Button>
          </div>
          <Button
            variant="glow"
            onClick={format === 'bibtex' ? handleBibtexExport : format === 'apa' ? handleAPAExport : handleCSVExport}
            disabled={isFieldSelectionEmpty || publications.length === 0}
            className="gap-2 font-mono w-full sm:w-auto"
          >
            <Download className="w-4 h-4" />
            {format === 'bibtex' ? `export_.bib` : format === 'apa' ? `export_.txt` : `export_.csv`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
