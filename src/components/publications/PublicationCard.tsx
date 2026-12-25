import { normalizePageRange } from '@/lib/bibtexFields';
import { Publication, Tag, Vault } from '@/types/database';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { VisibleColumns } from './ViewSettings';
import { LazyMarkdownRenderer as MarkdownRenderer } from '@/components/ui/LazyMarkdownRenderer';
import { useState } from 'react';
import {
  ExternalLink,
  MoreVertical,
  Edit,
  Trash2,
  Download,
  StickyNote,
  Link2,
  ChevronDown,
  Loader2 as LoadingIcon
} from 'lucide-react';
import { GoogleDriveIcon } from '@/components/ui/GoogleDriveIcon';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { HierarchicalTagBadge } from '@/components/tags/HierarchicalTagBadge';
import { ReadingProgressControl, ImportantToggle } from './ReadingStateControl';
import { SharedPaperCue } from './SharedPaperCue';
import type { SharedPublicationInfo } from '@/lib/sharedPublications';
import { getValidHttpUrl } from '@/lib/safeUrl';

interface PublicationCardProps {
  publication: Publication;
  tags: Tag[];
  allTags: Tag[];
  vaults?: Vault[];
  publicationVaults?: string[]; // IDs of vaults this publication belongs to
  relationsCount?: number;
  isSelected: boolean;
  isFocused?: boolean; // keyboard roving focus
  visibleColumns?: VisibleColumns;
  isVaultContext?: boolean; // If true, shows "remove from vault" instead of "delete"
  /** Hides the selection checkbox entirely — for read-only contexts with no
   * multi-select (e.g. the public curated view), where isSelected/onToggleSelect
   * are unused no-ops and showing the checkbox would just look broken. */
  hideCheckbox?: boolean;
  onToggleSelect: () => void;
  onOpen?: () => void;
  primaryActionLabel?: string;
  onDelete?: () => void;
  onExportBibtex: () => void;
  driveUrl?: string | null;
  driveLoading?: boolean;
  syncDiffCount?: number;
  syncLoading?: boolean;
  syncCooldownSeconds?: number;
  onCheckSync?: () => void;
  onUpdateReadingState?: (patch: Partial<Pick<Publication, 'reading_state' | 'important'>>) => void;
  /** Set when the paper is here because a vault was shared with the user. */
  shared?: SharedPublicationInfo;
}

export function PublicationCard({
  publication,
  tags,
  allTags,
  vaults = [],
  publicationVaults,
  relationsCount = 0,
  isSelected,
  isFocused = false,
  visibleColumns,
  isVaultContext = false,
  hideCheckbox = false,
  onToggleSelect,
  onOpen,
  primaryActionLabel = 'edit',
  onDelete,
  onExportBibtex,
  driveUrl,
  driveLoading = false,
  syncDiffCount,
  syncLoading = false,
  syncCooldownSeconds = 0,
  onCheckSync,
  onUpdateReadingState,
  shared,
}: PublicationCardProps) {
  const [notesExpanded, setNotesExpanded] = useState(false);
  // Only http(s) URLs become links (see getValidHttpUrl).
  const pdfHref = getValidHttpUrl(publication.pdf_url);
  const driveHref = getValidHttpUrl(driveUrl);
  
  const formatAuthors = (authors: string[]) => {
    if (authors.length === 0) return 'Unknown author';
    if (authors.length === 1) return authors[0];
    if (authors.length === 2) return authors.join(' & ');
    return `${authors[0]} et al.`;
  };

  // Default all properties visible if no visibleColumns provided
  const show = visibleColumns || {
    title: true,
    authors: true,
    year: true,
    journal: true,
    tags: true,
    vault: true,
    doi: true,
    notes: true,
    type: true,
    relations: true,
    pdf: true,
    abstract: false,
    reading_state: true,
    important: true,
  };

  return (
    <Card 
      className={cn(
        "group transition-all duration-300 border-2",
        onOpen && "cursor-pointer",
        isSelected 
          ? "border-primary bg-primary/5 shadow-lg glow-purple"
          : "border-border hover:border-primary",
        isFocused && "ring-2 ring-ring ring-offset-1 ring-offset-background"
      )}
      onClick={onOpen}
    >
      <CardContent className="p-3 sm:p-5">
        <div className="relative flex items-start gap-2 sm:gap-4">
          {!hideCheckbox && (
            <div
              className="absolute -left-2 -top-2 grid size-10 place-items-center sm:static sm:block sm:size-auto sm:pt-1"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect();
              }}
            >
              <Checkbox
                aria-label={`select ${publication.title}`}
                checked={isSelected}
                className="data-[state=checked]:bg-primary data-[state=checked]:border-primary size-6 rounded-md"
              />
            </div>
          )}

          <div className="flex-1 min-w-0">
            <div className="flex flex-col sm:gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex-1 min-w-0">
                <h3 className={cn(!hideCheckbox && "pl-8 sm:pl-0", "pr-8 sm:pr-0 [overflow-wrap:anywhere] font-bold text-base sm:text-lg text-foreground leading-tight line-clamp-3 sm:line-clamp-2 group-hover:text-primary transition-colors")}>
                  {shared && <SharedPaperCue shared={shared} />}
                  {publication.title}
                </h3>
                {(show.authors || show.year || show.type) && (
                  <p className="text-xs sm:text-sm text-muted-foreground mt-1.5 font-mono [overflow-wrap:anywhere]">
                    {show.authors && formatAuthors(publication.authors ?? [])}
                    {show.year && publication.year && (
                      <span className="text-neon-green">{show.authors ? ' • ' : ''}{publication.year}</span>
                    )}
                    {show.type && publication.publication_type && (
                      <span className="text-neon-blue">{(show.authors || show.year) ? ' • ' : ''}{publication.publication_type}</span>
                    )}
                  </p>
                )}
                {show.doi && publication.doi && (
                  <a
                    href={`https://doi.org/${encodeURIComponent(publication.doi)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="text-xs font-mono text-muted-foreground hover:text-foreground transition-colors mt-1 inline-block break-all"
                  >
                    {publication.doi}
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1 shrink-0 sm:justify-end">
                {show.pdf && pdfHref && (
                  <a
                    href={pdfHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-1 text-xs font-mono text-muted-foreground hover:text-foreground transition-colors px-1.5 py-1 rounded-md hover:bg-muted"
                  >
                    publisher_pdf
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {driveLoading && (
                  <span className="flex items-center px-1.5 py-1">
                    <LoadingIcon className="w-3 h-3 animate-spin text-muted-foreground" />
                  </span>
                )}
                {typeof syncDiffCount === 'number' && syncDiffCount > 0 && (
                  <Badge variant="outline" className="font-mono text-[10px] text-neon-orange border-neon-orange/40 bg-neon-orange/10">
                    sync+{syncDiffCount}
                  </Badge>
                )}
                {publication.detached_at && (
                  <Badge
                    variant="outline"
                    className="font-mono text-[10px] text-muted-foreground"
                    title="a detached copy: edits no longer sync with the shared paper it came from"
                  >
                    detached {publication.detached_at.slice(0, 10)}
                  </Badge>
                )}
                {!driveLoading && driveHref && (
                  <a
                    href={driveHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    title="open_in_drive"
                    className="flex items-center px-1.5 py-1 rounded-md hover:bg-muted transition-colors"
                  >
                    <GoogleDriveIcon className="w-3.5 h-3.5" />
                  </a>
                )}
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      aria-label={`actions for ${publication.title}`}
                      className="absolute -right-2 -top-2 size-10 sm:static sm:size-9 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 sm:data-[state=open]:opacity-100"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48 max-sm:[&_[role=menuitem]]:min-h-10">
                    {onOpen && (
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onOpen(); }}>
                        <Edit className="w-4 h-4 mr-2" />
                        {primaryActionLabel}
                      </DropdownMenuItem>
                    )}
                    {onCheckSync && (
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onCheckSync(); }} disabled={syncLoading || syncCooldownSeconds > 0 || !publication.doi}>
                        <LoadingIcon className={`w-4 h-4 mr-2 ${syncLoading ? 'animate-spin' : ''}`} />
                        {syncCooldownSeconds > 0 ? `sync cooldown ${syncCooldownSeconds}s` : 'sync details'}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onExportBibtex(); }}>
                      <Download className="w-4 h-4 mr-2" />
                      export bibtex
                    </DropdownMenuItem>
                    {onDelete && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem 
                          onClick={(e) => { e.stopPropagation(); onDelete(); }}
                          className="text-destructive dark:text-rose-300 focus:bg-destructive focus:text-destructive-foreground dark:focus:text-destructive-foreground"
                        >
                          <Trash2 className="w-4 h-4 mr-2" />
                          {isVaultContext ? 'remove from vault' : 'delete'}
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            {show.journal && publication.journal && (
              <p className="text-sm text-muted-foreground mt-2 italic font-light">
                {publication.journal}
                {publication.volume && `, vol. ${publication.volume}`}
                {publication.issue && `(${publication.issue})`}
                {publication.pages && `, pp. ${normalizePageRange(publication.pages)}`}
              </p>
            )}

            {show.vault && publicationVaults && publicationVaults.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {publicationVaults.map((vaultId) => {
                  const vault = vaults?.find(v => v.id === vaultId);
                  return vault ? (
                    <span
                      key={vaultId}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-mono bg-secondary border"
                    >
                      <div
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: vault.color ?? undefined }}
                      />
                      {vault.name}
                    </span>
                  ) : null;
                })}
              </div>
            )}

            {show.abstract && publication.abstract && (
              <p className="text-sm text-muted-foreground mt-2 line-clamp-2">
                {publication.abstract}
              </p>
            )}

            {/* Tags & metadata row */}
            <div className="flex flex-wrap items-center gap-2 mt-2 sm:mt-3">
              {show.tags && tags.map((tag) => (
                <HierarchicalTagBadge
                  key={tag.id}
                  tag={tag}
                  allTags={allTags}
                  size="sm"
                  showHierarchy
                />
              ))}

              <div className="flex flex-wrap items-center gap-2 ml-auto">
                {(show.reading_state || show.important) && (
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    {show.reading_state && (
                      <ReadingProgressControl
                        value={publication.reading_state}
                        onChange={onUpdateReadingState ? (value) => onUpdateReadingState({ reading_state: value }) : undefined}
                      />
                    )}
                    {show.important && (
                      <ImportantToggle
                        value={publication.important}
                        onChange={onUpdateReadingState ? (value) => onUpdateReadingState({ important: value }) : undefined}
                      />
                    )}
                  </div>
                )}
                {show.relations && relationsCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-xs font-mono text-muted-foreground">
                    <Link2 className="w-3.5 h-3.5" />
                    {relationsCount}
                  </span>
                )}
                {show.notes && publication.notes && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setNotesExpanded(!notesExpanded);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-mono text-neon-orange hover:text-neon-orange/80 transition-colors"
                    title="toggle notes"
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    notes
                    <ChevronDown className={cn("w-3 h-3 transition-transform", notesExpanded && "rotate-180")} />
                  </button>
                )}
              </div>
            </div>

            {/* Collapsible Notes Preview */}
            {show.notes && publication.notes && notesExpanded && (
              <div className="mt-4 pt-4 border-t border-border/50" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center gap-2 mb-2">
                  <StickyNote className="w-3.5 h-3.5 text-neon-orange" />
                  <span className="text-xs font-mono text-muted-foreground">// notes</span>
                </div>
                <div className="prose prose-sm dark:prose-invert max-w-none p-3 rounded-md bg-muted/30 border border-border/50">
                  <MarkdownRenderer compact>
                    {publication.notes}
                  </MarkdownRenderer>
                </div>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
