import { Publication, PublicationRelation, Tag, Vault, relationLabel } from '@/types/database';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatTimeAgo } from '@/lib/utils';
import { LazyMarkdownRenderer as MarkdownRenderer } from '@/components/ui/LazyMarkdownRenderer';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { HierarchicalTagBadge } from '@/components/tags/HierarchicalTagBadge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Download, ExternalLink, FileText, Link2, Loader2 as LoadingIcon, Pencil } from 'lucide-react';
import { GoogleDriveIcon } from '@/components/ui/GoogleDriveIcon';
import { ReadingProgressControl, ImportantToggle } from './ReadingStateControl';
import { getValidHttpUrl } from '@/lib/safeUrl';

interface PublicationViewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  publication: Publication | null;
  tags: Tag[];
  allTags: Tag[];
  publications?: Publication[];
  relations?: PublicationRelation[];
  onEdit?: (publication: Publication) => void;
  onExport?: (publication: Publication) => void;
  driveUrl?: string | null;
  driveLoading?: boolean;
  showWorkflowBadges?: boolean;
  /**
   * Vaults the user can add papers to, for copy_to_vault (#339): what a viewer of this paper's vault
   * gets in place of editing. Shown with onAddToVaults, when there's at least one.
   */
  copyTargetVaults?: Vault[];
  onAddToVaults?: (publicationId: string, vaultIds: string[]) => Promise<void>;
}

const DETAIL_FIELDS: Array<{ key: keyof Publication; label: string }> = [
  { key: 'journal', label: 'journal' },
  { key: 'booktitle', label: 'booktitle' },
  { key: 'publisher', label: 'publisher' },
  { key: 'institution', label: 'institution' },
  { key: 'school', label: 'school' },
  { key: 'organization', label: 'organization' },
  { key: 'volume', label: 'volume' },
  { key: 'issue', label: 'issue' },
  { key: 'pages', label: 'pages' },
  { key: 'chapter', label: 'chapter' },
  { key: 'edition', label: 'edition' },
  { key: 'series', label: 'series' },
  { key: 'number', label: 'number' },
  { key: 'type', label: 'type' },
  { key: 'eid', label: 'eid' },
  { key: 'isbn', label: 'isbn' },
  { key: 'issn', label: 'issn' },
  { key: 'bibtex_key', label: 'bibtex_key' },
  { key: 'howpublished', label: 'howpublished' },
];

export function PublicationViewDialog({
  open,
  onOpenChange,
  publication,
  tags,
  allTags,
  publications = [],
  relations = [],
  onEdit,
  onExport,
  driveUrl,
  driveLoading = false,
  showWorkflowBadges = false,
  copyTargetVaults = [],
  onAddToVaults,
}: PublicationViewDialogProps) {
  if (!publication) return null;

  // Only http(s) URLs become links (see getValidHttpUrl).
  const urlHref = getValidHttpUrl(publication.url);
  const pdfHref = getValidHttpUrl(publication.pdf_url);
  const driveHref = getValidHttpUrl(driveUrl);

  const metadata = DETAIL_FIELDS.filter(({ key }) => {
    const value = publication[key];
    return Array.isArray(value) ? value.length > 0 : Boolean(value);
  });

  const publicationById = new Map(publications.map((pub) => [pub.id, pub]));
  const relatedPublications = relations
    .map((relation) => {
      const isSource = relation.publication_id === publication.id;
      const isTarget = relation.related_publication_id === publication.id;
      if (!isSource && !isTarget) return null;

      const relatedId = isSource ? relation.related_publication_id : relation.publication_id;
      const relatedPublication = publicationById.get(relatedId);
      if (!relatedPublication) return null;

      return {
        relation,
        relatedPublication,
        direction: isSource ? 'outgoing' : 'incoming',
        label: relationLabel(relation.relation_type, isSource ? 'outgoing' : 'incoming'),
      };
    })
    .filter((item): item is {
      relation: PublicationRelation;
      relatedPublication: Publication;
      direction: 'outgoing' | 'incoming';
      label: string;
    } => Boolean(item));

  const canCopy = Boolean(onAddToVaults) && copyTargetVaults.length > 0;
  const hasNotes = Boolean(publication.notes);
  const hasTags = tags.length > 0;
  const hasRelations = relatedPublications.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="dialog-mobile publication-view-dialog max-w-[100vw] border-2 bg-card/95 backdrop-blur-xl overflow-hidden shadow-2xl sm:rounded-2xl sm:h-auto sm:w-[95vw] sm:max-w-3xl sm:max-h-[90vh] p-0 gap-0">
        <DialogHeader className="shrink-0 space-y-3 px-4 sm:px-6 pt-[max(env(safe-area-inset-top),1rem)] sm:pt-6 pb-4 border-b border-border/60">
          <div className="flex flex-wrap items-center gap-2">
            {publication.publication_type && (
              <Badge variant="outline" className="font-mono text-xs">
                {publication.publication_type}
              </Badge>
            )}
            {publication.year && (
              <Badge variant="secondary" className="font-mono text-xs">
                {publication.year}
              </Badge>
            )}
            {showWorkflowBadges && (
              <div className="flex items-center gap-1 ml-auto">
                <ReadingProgressControl value={publication.reading_state} />
                <ImportantToggle value={publication.important} />
              </div>
            )}
          </div>
          <DialogTitle className="pr-8 text-xl sm:text-2xl font-bold font-mono leading-tight">
            // {publication.title}
          </DialogTitle>
          <DialogDescription className="text-sm font-mono">
            {publication.authors?.length ? publication.authors.join(', ') : 'unknown author'}
            {publication.updated_at && ` • updated ${formatTimeAgo(publication.updated_at)}`}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-5 sm:space-y-6 px-4 sm:px-6 py-4 sm:py-6">
          {(publication.doi || urlHref || pdfHref || driveLoading || driveHref) && (
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2">
              {publication.doi && (
                <Button asChild variant="outline" size="sm" className="w-full justify-start sm:w-auto font-mono">
                  <a
                    href={`https://doi.org/${encodeURIComponent(publication.doi)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink className="w-4 h-4 mr-2" />
                    doi
                  </a>
                </Button>
              )}
              {urlHref && (
                <Button asChild variant="outline" size="sm" className="w-full justify-start sm:w-auto font-mono">
                  <a href={urlHref} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="w-4 h-4 mr-2" />
                    link
                  </a>
                </Button>
              )}
              {pdfHref && (
                <Button asChild variant="outline" size="sm" className="w-full justify-start sm:w-auto font-mono">
                  <a href={pdfHref} target="_blank" rel="noopener noreferrer">
                    <FileText className="w-4 h-4 mr-2" />
                    publisher_pdf
                  </a>
                </Button>
              )}
              {driveLoading && (
                <Button variant="outline" size="sm" className="w-full justify-start sm:w-auto font-mono" disabled>
                  <LoadingIcon className="w-4 h-4 mr-2 animate-spin" />
                  drive_pdf
                </Button>
              )}
              {!driveLoading && driveHref && (
                <Button asChild variant="outline" size="sm" className="w-full justify-start sm:w-auto font-mono">
                  <a href={driveHref} target="_blank" rel="noopener noreferrer">
                    <GoogleDriveIcon className="w-4 h-4 mr-2" />
                    drive_pdf
                  </a>
                </Button>
              )}
            </div>
          )}

          {tags.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold font-mono">tags</h3>
              <div className="flex flex-wrap gap-2">
                {tags.map((tag) => (
                  <HierarchicalTagBadge
                    key={tag.id}
                    tag={tag}
                    allTags={allTags}
                    size="sm"
                    showHierarchy
                  />
                ))}
              </div>
            </section>
          )}

          {publication.abstract && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold font-mono">abstract</h3>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap leading-6">
                {publication.abstract}
              </p>
            </section>
          )}

          {(hasTags || hasRelations || hasNotes) && (
            <Tabs defaultValue={hasRelations ? 'relationships' : hasTags ? 'tags' : 'notes'} className="space-y-3">
              {/* No notes tab without notes: a public vault's visitors never get them (#463). */}
              <TabsList className={`grid w-full font-mono ${hasNotes ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <TabsTrigger value="relationships" disabled={!hasRelations}>relationships</TabsTrigger>
                <TabsTrigger value="tags" disabled={!hasTags}>tags</TabsTrigger>
                {hasNotes && <TabsTrigger value="notes">notes</TabsTrigger>}
              </TabsList>

              <TabsContent value="relationships" className="space-y-2">
                <h3 className="text-sm font-semibold font-mono">relationships</h3>
                <div className="space-y-2">
                  {relatedPublications.map(({ relation, relatedPublication, label }) => (
                    <div key={relation.id} className="rounded-lg border bg-muted/10 p-3">
                      <div className="flex items-start gap-3">
                        <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline" className="font-mono text-xs">
                              {label}
                            </Badge>
                            {relatedPublication.year && (
                              <Badge variant="secondary" className="font-mono text-xs">
                                {relatedPublication.year}
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm font-medium leading-snug">{relatedPublication.title}</p>
                          {relatedPublication.authors?.length ? (
                            <p className="text-xs text-muted-foreground font-mono">
                              {relatedPublication.authors.join(', ')}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </TabsContent>

              <TabsContent value="tags" className="space-y-2">
                <h3 className="text-sm font-semibold font-mono">tags</h3>
                <div className="flex flex-wrap gap-2">
                  {tags.map((tag) => (
                    <HierarchicalTagBadge key={tag.id} tag={tag} allTags={allTags} size="sm" showHierarchy />
                  ))}
                </div>
              </TabsContent>

              {hasNotes && (
                <TabsContent value="notes" className="space-y-2">
                  <h3 className="text-sm font-semibold font-mono">notes</h3>
                  <div className="rounded-lg border bg-muted/20 p-4">
                    <MarkdownRenderer compact>{publication.notes || ''}</MarkdownRenderer>
                  </div>
                </TabsContent>
              )}
            </Tabs>
          )}

          {(metadata.length > 0 || publication.editor?.length || publication.keywords?.length) && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold font-mono">details</h3>
              <dl className="grid gap-3 sm:grid-cols-2">
                {metadata.map(({ key, label }) => (
                  <div key={key} className="rounded-lg border bg-muted/10 p-3">
                    <dt className="text-xs font-mono text-muted-foreground">{label}</dt>
                    <dd className="mt-1 text-sm break-words">{String(publication[key])}</dd>
                  </div>
                ))}
                {publication.editor?.length ? (
                  <div className="rounded-lg border bg-muted/10 p-3">
                    <dt className="text-xs font-mono text-muted-foreground">editor</dt>
                    <dd className="mt-1 text-sm break-words">{publication.editor.join(', ')}</dd>
                  </div>
                ) : null}
                {publication.keywords?.length ? (
                  <div className="rounded-lg border bg-muted/10 p-3">
                    <dt className="text-xs font-mono text-muted-foreground">keywords</dt>
                    <dd className="mt-1 text-sm break-words">{publication.keywords.join(', ')}</dd>
                  </div>
                ) : null}
              </dl>
            </section>
          )}
        </div>

        {(onEdit || onExport || canCopy) && (
          <DialogFooter className="shrink-0 border-t border-border/60 px-4 sm:px-6 pt-4 pb-[max(env(safe-area-inset-bottom),1rem)] sm:py-4 flex-col-reverse sm:flex-row gap-2">
            {canCopy && (
              <Select
                value=""
                onValueChange={(vaultId) => {
                  // The hook shows the outcome (added / already there / error) as a toast.
                  void onAddToVaults?.(publication.id, [vaultId])?.catch(() => undefined);
                }}
              >
                <SelectTrigger className="w-full sm:w-56 font-mono" aria-label="copy_to_vault">
                  <SelectValue placeholder="copy_to_vault" />
                </SelectTrigger>
                <SelectContent>
                  {copyTargetVaults.map((vault) => (
                    <SelectItem key={vault.id} value={vault.id}>
                      <div className="flex items-center gap-2 font-mono">
                        <div className="w-3 h-3 rounded-md" style={{ backgroundColor: vault.color ?? undefined }} />
                        {vault.name}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {onExport && (
              <Button type="button" variant="outline" className="w-full sm:w-auto font-mono" onClick={() => onExport(publication)}>
                <Download className="w-4 h-4 mr-2" />
                export
              </Button>
            )}
            {onEdit && (
              <Button type="button" className="w-full sm:w-auto font-mono" onClick={() => onEdit(publication)}>
                <Pencil className="w-4 h-4 mr-2" />
                edit
              </Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
