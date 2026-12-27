import { memo, forwardRef, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Publication, Tag, Vault } from '@/types/database';
import { DraggablePublication, PublicationDragHandle } from '@/components/dnd/DraggablePublication';
import {
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from '@/components/ui/table';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { HierarchicalTagBadge } from '@/components/tags/HierarchicalTagBadge';
import { ReadingProgressControl, ImportantToggle } from './ReadingStateControl';
import { VisibleColumns } from './ViewSettings';
import type { SortField, SortDirection } from '@/types/sorting';
import {
  MoreVertical,
  Edit,
  Trash2,
  Download,
  ExternalLink,
  FileText,
  StickyNote,
  Link2,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Loader2 as LoadingIcon,
} from 'lucide-react';
import { GoogleDriveIcon } from '@/components/ui/GoogleDriveIcon';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { getValidHttpUrl } from '@/lib/safeUrl';
import { SharedPaperCue } from './SharedPaperCue';
import type { SharedPublicationInfo } from '@/lib/sharedPublications';
import { COLUMN_WIDTHS, MAX_COLUMN_WIDTH, clampColumnWidth, tableColumnWidths, type TableColumnKey } from '@/lib/tableColumns';
import { useColumnWidths } from '@/hooks/useColumnWidths';

interface PublicationTableProps {
  publications: Publication[];
  tags: Tag[];
  vaults: Vault[];
  publicationTagsMap: Record<string, string[]>;
  publicationVaultsMap?: Record<string, string[]>; // Map of publication IDs to vault IDs
  relationsCountMap: Record<string, number>;
  selectedIds: Set<string>;
  visibleColumns: VisibleColumns;
  isVaultContext?: boolean; // If true, shows "remove from vault" instead of "delete"
  dragDisabled?: boolean;
  onToggleSelect: (id: string) => void;
  onOpen?: (pub: Publication) => void;
  primaryActionLabel?: string;
  onDelete?: (pub: Publication) => void;
  /** Papers here because a vault was shared with the user, by id. */
  sharedPublications?: Record<string, SharedPublicationInfo>;
  onExportBibtex: (pub: Publication) => void;
  driveUrlsMap?: Record<string, string | null>;
  /** Set to this table's scrollToIndex, for keyboard navigation to reach rows that aren't mounted. */
  scrollToIndexRef?: MutableRefObject<((index: number) => void) | null>;
  driveLoading?: boolean;
  syncDiffCounts?: Record<string, number>;
  syncLoadingIds?: Set<string>;
  syncCooldowns?: Record<string, number>;
  onCheckSync?: (pub: Publication) => void;
  /** Called when the last rows come into view, to load the next page of a paged list. */
  onEndReached?: () => void;
  onUpdateReadingState?: (pub: Publication, patch: Partial<Pick<Publication, 'reading_state' | 'important'>>) => void;
  // Sort props
  sortBy: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
  // Keyboard navigation props
  focusedIndex?: number;
  kbItemProps?: (index: number) => {
    onClick?: (e: React.MouseEvent) => void;
    onDoubleClick?: (e: React.MouseEvent) => void;
  } & Record<string, unknown>;
}

const EMPTY_STRING_ARRAY: string[] = [];

function formatAuthors(authors: string[]) {
  if (authors.length === 0) return '—';
  if (authors.length === 1) return authors[0];
  if (authors.length === 2) return authors.join(' & ');
  return `${authors[0]} et al.`;
}

function truncateText(text: string | null, maxLength: number = 50) {
  if (!text) return '—';
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...';
}

/** The sort arrow of a sortable column's header. */
function SortIndicator({ field, sortBy, sortDirection }: { field: SortField; sortBy: SortField; sortDirection: SortDirection }) {
  if (sortBy !== field) return <ArrowUpDown className="w-3 h-3 ml-1 opacity-0 group-hover/sort:opacity-50 transition-opacity" />;
  return sortDirection === 'asc'
    ? <ArrowUp className="w-3 h-3 ml-1 text-primary" />
    : <ArrowDown className="w-3 h-3 ml-1 text-primary" />;
}

interface ColumnResize {
  /** The column's width as shown. */
  width: number;
  /** While its edge is dragged: the width so far, not yet stored. */
  onDrag: (column: TableColumnKey, width: number) => void;
  /** The width to keep (dragging ended, or an arrow key). */
  onResize: (column: TableColumnKey, width: number) => void;
  onReset: (column: TableColumnKey) => void;
}

/**
 * The edge of a column's header: drag it, or focus it and use the arrow keys (shift for bigger
 * steps), to resize the column; double-click it to put the column back to its default width.
 * Defined at module level so it stays mounted, and keeps its pointer capture, while the table
 * re-renders during a drag.
 */
function ColumnResizeHandle({ column, label, width, onDrag, onResize, onReset }: { column: TableColumnKey; label: string } & ColumnResize) {
  const start = useRef<{ x: number; width: number } | null>(null);
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    start.current = { x: e.clientX, width };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (start.current) onDrag(column, clampColumnWidth(column, start.current.width + e.clientX - start.current.x));
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    const next = start.current.width + e.clientX - start.current.x;
    start.current = null;
    onResize(column, next);
  };
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    onResize(column, width + (e.shiftKey ? 64 : 16) * (e.key === 'ArrowRight' ? 1 : -1));
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`resize ${label} column`}
      aria-valuenow={width}
      aria-valuemin={COLUMN_WIDTHS[column].min}
      aria-valuemax={MAX_COLUMN_WIDTH}
      tabIndex={0}
      title="drag to resize, double-click to reset"
      className="absolute right-0 top-0 z-10 h-full w-2 cursor-col-resize touch-none select-none border-r-2 border-transparent hover:border-primary/60 focus-visible:border-primary focus-visible:outline-none"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => { e.stopPropagation(); onReset(column); }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
    />
  );
}

/** A resizable header cell; sortable when given a field. */
function ColumnHead({ column, label, field, sort, resize, className, children }: {
  column: TableColumnKey;
  label: string;
  field?: SortField;
  sort: { sortBy: SortField; sortDirection: SortDirection; onSort: (field: SortField) => void };
  resize: ColumnResize;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <TableHead
      className={cn('relative font-mono text-xs', field && 'cursor-pointer select-none group/sort hover:text-foreground transition-colors', className)}
      onClick={field ? () => sort.onSort(field) : undefined}
    >
      {field ? (
        <span className="inline-flex items-center">
          {children}
          <SortIndicator field={field} sortBy={sort.sortBy} sortDirection={sort.sortDirection} />
        </span>
      ) : children}
      <ColumnResizeHandle column={column} label={label} {...resize} />
    </TableHead>
  );
}

export function PublicationTable({
  publications,
  tags,
  vaults,
  publicationTagsMap,
  publicationVaultsMap,
  relationsCountMap,
  selectedIds,
  visibleColumns,
  isVaultContext = false,
  dragDisabled = false,
  onToggleSelect,
  onOpen,
  primaryActionLabel = 'edit',
  onDelete,
  sharedPublications,
  onExportBibtex,
  driveUrlsMap = {},
  driveLoading = false,
  syncDiffCounts = {},
  syncLoadingIds = new Set(),
  syncCooldowns = {},
  onCheckSync,
  onEndReached,
  onUpdateReadingState,
  sortBy,
  sortDirection,
  onSort,
  focusedIndex,
  kbItemProps,
  scrollToIndexRef,
}: PublicationTableProps) {
  // Only the rows on screen (and a few either side) are in the DOM. The rows scroll inside this
  // table's own area, below its sticky header, whose height offsets them.
  const scrollRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLTableSectionElement>(null);
  const [headHeight, setHeadHeight] = useState(0);
  useLayoutEffect(() => {
    const head = headRef.current;
    if (!head) return;
    const measure = () => setHeadHeight(head.getBoundingClientRect().height);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(head);
    return () => observer.disconnect();
  }, []);
  // Fixed column widths (src/lib/tableColumns.ts): the browser can't size columns from the rows,
  // because only the mounted rows would count and the columns would jump while scrolling.
  const [areaWidth, setAreaWidth] = useState(0);
  useLayoutEffect(() => {
    const area = scrollRef.current;
    if (!area) return;
    const measure = () => setAreaWidth(area.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, []);
  const { widths: storedWidths, setWidth, resetWidth } = useColumnWidths();
  // While a column's edge is dragged its width lives here, and is stored when the drag ends.
  const [dragWidth, setDragWidth] = useState<{ key: TableColumnKey; width: number } | null>(null);
  const columns = tableColumnWidths(visibleColumns, dragWidth ? { ...storedWidths, [dragWidth.key]: dragWidth.width } : storedWidths, areaWidth);
  const tableWidth = columns.reduce((sum, c) => sum + c.width, 0);
  const widthOf = (key: TableColumnKey) => columns.find((c) => c.key === key)?.width ?? COLUMN_WIDTHS[key].initial;
  const sort = { sortBy, sortDirection, onSort };
  const onDrag = (key: TableColumnKey, width: number) => setDragWidth({ key, width });
  const onResize = (key: TableColumnKey, width: number) => { setWidth(key, width); setDragWidth(null); };
  const head = (key: TableColumnKey) => ({ sort, resize: { width: widthOf(key), onDrag, onResize, onReset: resetWidth } });

  const rowVirtualizer = useVirtualizer({
    count: publications.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 57,
    overscan: 10,
    scrollMargin: headHeight,
    scrollPaddingStart: headHeight,
    getItemKey: (index) => publications[index]?.id ?? index,
  });
  useEffect(() => {
    if (!scrollToIndexRef) return;
    scrollToIndexRef.current = (index) => rowVirtualizer.scrollToIndex(index, { align: 'auto' });
  }, [scrollToIndexRef, rowVirtualizer]);
  const lastVisibleRow = rowVirtualizer.getVirtualItems().at(-1)?.index ?? -1;
  useEffect(() => {
    if (onEndReached && publications.length > 0 && lastVisibleRow >= publications.length - 15) onEndReached();
  }, [onEndReached, lastVisibleRow, publications.length]);
  const virtualRows = rowVirtualizer.getVirtualItems();
  const lastRow = virtualRows[virtualRows.length - 1];
  // Spacer rows keep the scroll height of the rows that aren't mounted.
  const spaceAbove = virtualRows.length > 0 ? virtualRows[0].start - headHeight : 0;
  const spaceBelow = lastRow ? rowVirtualizer.getTotalSize() - (lastRow.end - headHeight) : 0;

  return (
    <div ref={scrollRef} className="w-full border border-border rounded-lg overflow-auto scrollbar-thin max-h-[calc(100vh-16rem)]">
      <table className="caption-bottom text-sm [&_td]:overflow-hidden" style={{ tableLayout: 'fixed', width: tableWidth }}>
        <colgroup>
          {columns.map((c) => <col key={c.key} data-column={c.key} style={{ width: `${c.width}px` }} />)}
        </colgroup>
        <thead ref={headRef} className="[&_tr]:border-b sticky top-0 z-10 bg-background/95 backdrop-blur-sm">
          <TableRow className="bg-muted/30 hover:bg-muted/30">
            <TableHead>
              <span className="sr-only">select</span>
            </TableHead>
            {visibleColumns.title && (
              <ColumnHead {...head('title')} column="title" label="title" field="title">title</ColumnHead>
            )}
            {visibleColumns.authors && (
              <ColumnHead {...head('authors')} column="authors" label="authors" field="authors">authors</ColumnHead>
            )}
            {visibleColumns.year && (
              <ColumnHead {...head('year')} column="year" label="year" field="year">year</ColumnHead>
            )}
            {visibleColumns.journal && (
              <ColumnHead {...head('journal')} column="journal" label="journal" field="journal">journal</ColumnHead>
            )}
            {visibleColumns.tags && (
              <ColumnHead {...head('tags')} column="tags" label="tags">tags</ColumnHead>
            )}
            {visibleColumns.vault && (
              <ColumnHead {...head('vault')} column="vault" label="vault">vault</ColumnHead>
            )}
            {visibleColumns.type && (
              <ColumnHead {...head('type')} column="type" label="type" field="type">type</ColumnHead>
            )}
            {visibleColumns.reading_state && (
              <ColumnHead {...head('reading_state')} column="reading_state" label="state" field="reading_state">state</ColumnHead>
            )}
            {visibleColumns.important && (
              <ColumnHead {...head('important')} column="important" label="important" field="important" className="text-center">★</ColumnHead>
            )}
            {visibleColumns.relations && (
              <ColumnHead {...head('relations')} column="relations" label="links" className="text-center">links</ColumnHead>
            )}
            {visibleColumns.doi && (
              <ColumnHead {...head('doi')} column="doi" label="doi" className="text-center">doi</ColumnHead>
            )}
            {visibleColumns.pdf && (
              <ColumnHead {...head('pdf')} column="pdf" label="pdf" className="text-center">pdf</ColumnHead>
            )}
            {visibleColumns.notes && (
              <ColumnHead {...head('notes')} column="notes" label="notes" className="text-center">notes</ColumnHead>
            )}
            {visibleColumns.abstract && (
              <ColumnHead {...head('abstract')} column="abstract" label="abstract">abstract</ColumnHead>
            )}
            <TableHead>
              <span className="sr-only">actions</span>
            </TableHead>
          </TableRow>
        </thead>
        <TableBody>
          {spaceAbove > 0 && (
            <tr aria-hidden="true"><td colSpan={100} style={{ height: spaceAbove, padding: 0 }} /></tr>
          )}
          {virtualRows.map((row) => {
            const index = row.index;
            const pub = publications[index];
            const isSelected = selectedIds.has(pub.id);
            const dragPublicationIds = isSelected && selectedIds.size > 1
              ? Array.from(selectedIds)
              : [pub.id];

            return (
              <DraggablePublication key={row.key} publicationId={pub.id} dragPublicationIds={dragPublicationIds} disabled={dragDisabled}>
                {({ ref, listeners, attributes, isDragging }) => (
                  <PublicationTableRow
                    pub={pub}
                    index={index}
                    dataIndex={index}
                    tags={tags}
                    tagIds={publicationTagsMap[pub.id] || EMPTY_STRING_ARRAY}
                    vaults={vaults}
                    publicationVaultIds={publicationVaultsMap?.[pub.id]}
                    isSelected={isSelected}
                    isFocused={focusedIndex === index}
                    relCount={relationsCountMap[pub.id] || 0}
                    visibleColumns={visibleColumns}
                    isVaultContext={isVaultContext}
                    onToggleSelect={onToggleSelect}
                    onOpen={onOpen}
                    primaryActionLabel={primaryActionLabel}
                    onDelete={onDelete}
                    shared={sharedPublications?.[pub.id]}
                    onExportBibtex={onExportBibtex}
                    driveUrl={driveUrlsMap[pub.id] ?? null}
                    driveLoading={driveLoading}
                    syncDiffCount={syncDiffCounts[pub.id] || 0}
                    syncLoading={syncLoadingIds.has(pub.id)}
                    syncCooldown={syncCooldowns[pub.id] || 0}
                    onCheckSync={onCheckSync}
                    onUpdateReadingState={onUpdateReadingState}
                    kbItemProps={kbItemProps}
                    ref={(el) => {
                      ref(el);
                      rowVirtualizer.measureElement(el);
                    }}
                    listeners={listeners}
                    attributes={attributes}
                    isDragging={isDragging}
                  />
                )}
              </DraggablePublication>
            );
          })}
          {spaceBelow > 0 && (
            <tr aria-hidden="true"><td colSpan={100} style={{ height: spaceBelow, padding: 0 }} /></tr>
          )}
        </TableBody>
      </table>
    </div>
  );
}

interface PublicationTableRowProps extends Omit<PublicationDragHandle, 'ref'> {
  pub: Publication;
  index: number;
  tags: Tag[];
  tagIds: string[];
  vaults: Vault[];
  publicationVaultIds?: string[];
  isSelected: boolean;
  isFocused: boolean;
  relCount: number;
  visibleColumns: VisibleColumns;
  isVaultContext: boolean;
  onToggleSelect: (id: string) => void;
  onOpen?: (pub: Publication) => void;
  primaryActionLabel: string;
  onDelete?: (pub: Publication) => void;
  shared?: SharedPublicationInfo;
  onExportBibtex: (pub: Publication) => void;
  driveUrl: string | null;
  driveLoading: boolean;
  /** The row's index, as data-index, for the virtualizer to measure it. */
  dataIndex?: number;
  syncDiffCount: number;
  syncLoading: boolean;
  syncCooldown: number;
  onCheckSync?: (pub: Publication) => void;
  onUpdateReadingState?: (pub: Publication, patch: Partial<Pick<Publication, 'reading_state' | 'important'>>) => void;
  kbItemProps?: (index: number) => {
    onClick?: (e: React.MouseEvent) => void;
    onDoubleClick?: (e: React.MouseEvent) => void;
  } & Record<string, unknown>;
}

// Memoized so dragging anything else on the page (a sidebar vault, another
// row) doesn't re-render every row's full cell markup on every pointer-move —
// dnd-kit's DndContext re-renders all draggable/droppable consumers on every
// frame of any drag, so this boundary is what keeps that cheap. Every prop
// here must stay referentially/value stable across unrelated re-renders for
// the memoization to actually pay off — see the call site in PublicationTable.
const PublicationTableRow = memo(forwardRef<HTMLTableRowElement, PublicationTableRowProps>(function PublicationTableRow({
  pub,
  index,
  tags,
  tagIds,
  vaults,
  publicationVaultIds,
  isSelected,
  isFocused,
  relCount,
  visibleColumns,
  isVaultContext,
  onToggleSelect,
  onOpen,
  primaryActionLabel,
  onDelete,
  shared,
  dataIndex,
  onExportBibtex,
  driveUrl,
  driveLoading,
  syncDiffCount,
  syncLoading,
  syncCooldown,
  onCheckSync,
  onUpdateReadingState,
  kbItemProps,
  listeners,
  attributes,
  isDragging,
}, ref) {
  // Only http(s) URLs become links (see getValidHttpUrl).
  const pdfHref = getValidHttpUrl(pub.pdf_url);
  const driveHref = getValidHttpUrl(driveUrl);
  const pubTags = tags.filter((t) => tagIds.includes(t.id));
  const kbProps = kbItemProps ? kbItemProps(index) : {};
  const {
    onClick: kbOnClick,
    onDoubleClick: kbOnDoubleClick,
    ...rowKbProps
  } = kbProps;

  return (
    <TableRow
      ref={ref}
      data-index={dataIndex}
      {...listeners}
      {...attributes}
      className={cn(
        'transition-colors',
        onOpen && 'cursor-pointer',
        isSelected && 'bg-primary/5',
        isFocused && 'ring-2 ring-inset ring-ring',
        isDragging && 'opacity-40'
      )}
      onClick={(e) => {
        kbOnClick?.(e);
        if (!e.defaultPrevented && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
          onOpen?.(pub);
        }
      }}
      onDoubleClick={(e) => {
        kbOnDoubleClick?.(e);
      }}
      {...rowKbProps}
      role="row"
      aria-selected={isSelected}
    >
      <TableCell onClick={(e) => e.stopPropagation()}>
        <Checkbox
          aria-label={`select ${pub.title}`}
          checked={isSelected}
          onCheckedChange={() => onToggleSelect(pub.id)}
          className="size-6 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
        />
      </TableCell>

      {visibleColumns.title && (
        <TableCell className="font-medium">
          <span className="line-clamp-2 hover:text-primary transition-colors">
            {shared && <SharedPaperCue shared={shared} />}
            {pub.title}
          </span>
          {syncDiffCount > 0 && (
            <Badge variant="outline" className="mt-1 w-fit font-mono text-[10px] text-neon-orange border-neon-orange/40 bg-neon-orange/10">
              sync+{syncDiffCount}
            </Badge>
          )}
        </TableCell>
      )}

      {visibleColumns.authors && (
        <TableCell className="text-muted-foreground text-sm font-mono break-words">
          {formatAuthors(pub.authors ?? [])}
        </TableCell>
      )}

      {visibleColumns.year && (
        <TableCell className="text-neon-green font-mono text-sm">
          {pub.year || '—'}
        </TableCell>
      )}

      {visibleColumns.journal && (
        <TableCell className="text-muted-foreground text-sm italic truncate">
          {pub.journal || '—'}
        </TableCell>
      )}

      {visibleColumns.tags && (
        <TableCell onClick={(e) => e.stopPropagation()}>
          <div className="flex flex-wrap gap-1">
            {pubTags.length === 0 ? (
              <span className="text-muted-foreground text-xs">—</span>
            ) : (
              pubTags.slice(0, 3).map((tag) => (
                <HierarchicalTagBadge
                  key={tag.id}
                  tag={tag}
                  allTags={tags}
                  size="sm"
                />
              ))
            )}
            {pubTags.length > 3 && (
              <span className="text-xs text-muted-foreground font-mono">
                +{pubTags.length - 3}
              </span>
            )}
          </div>
        </TableCell>
      )}

      {visibleColumns.vault && (
        <TableCell className="text-sm font-mono text-muted-foreground">
          {publicationVaultIds && publicationVaultIds.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {publicationVaultIds.slice(0, 2).map((vaultId) => {
                const vault = vaults.find(v => v.id === vaultId);
                return vault ? (
                  <span
                    key={vaultId}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-secondary border"
                  >
                    <div
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: vault.color ?? undefined }}
                    />
                    {vault.name}
                  </span>
                ) : null;
              })}
              {publicationVaultIds.length > 2 && (
                <span className="text-xs text-muted-foreground">
                  +{publicationVaultIds.length - 2}
                </span>
              )}
            </div>
          ) : (
            <span className="text-muted-foreground text-xs">—</span>
          )}
        </TableCell>
      )}

      {visibleColumns.type && (
        <TableCell className="text-xs font-mono text-muted-foreground">
          {pub.publication_type || '—'}
        </TableCell>
      )}

      {visibleColumns.reading_state && (
        <TableCell onClick={(e) => e.stopPropagation()}>
          <ReadingProgressControl
            value={pub.reading_state}
            onChange={onUpdateReadingState && (!shared || shared.canEdit) ? (value) => onUpdateReadingState(pub, { reading_state: value }) : undefined}
          />
        </TableCell>
      )}

      {visibleColumns.important && (
        <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
          <ImportantToggle
            value={pub.important}
            onChange={onUpdateReadingState && (!shared || shared.canEdit) ? (value) => onUpdateReadingState(pub, { important: value }) : undefined}
          />
        </TableCell>
      )}

      {visibleColumns.relations && (
        <TableCell className="text-center">
          {relCount > 0 ? (
            <div className="flex items-center justify-center gap-1 text-primary">
              <Link2 className="w-3.5 h-3.5" />
              <span className="text-xs font-mono">{relCount}</span>
            </div>
          ) : (
            <span className="text-muted-foreground text-xs">—</span>
          )}
        </TableCell>
      )}

      {visibleColumns.doi && (
        <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
          {pub.doi ? (
            <a
              href={`https://doi.org/${encodeURIComponent(pub.doi)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-cyber-blue transition-colors"
              title={pub.doi}
            >
              <ExternalLink className="w-4 h-4 mx-auto" />
            </a>
          ) : (
            <span className="text-muted-foreground text-xs">—</span>
          )}
        </TableCell>
      )}

      {visibleColumns.pdf && (
        <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-center gap-1.5">
            {pdfHref ? (
              <a
                href={pdfHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-hot-pink transition-colors"
                title="publisher_pdf"
              >
                <FileText className="w-4 h-4" />
              </a>
            ) : null}
            {driveLoading ? (
              <LoadingIcon className="w-3 h-3 animate-spin text-muted-foreground" />
            ) : driveHref ? (
              <a
                href={driveHref}
                target="_blank"
                rel="noopener noreferrer"
                title="open_in_drive"
                className="transition-colors hover:opacity-80"
              >
                <GoogleDriveIcon className="w-4 h-4" />
              </a>
            ) : null}
            {!pdfHref && !driveLoading && !driveHref && (
              <span className="text-muted-foreground text-xs">—</span>
            )}
          </div>
        </TableCell>
      )}

      {visibleColumns.notes && (
        <TableCell className="text-center">
          {pub.notes ? (
            <div title="has notes">
              <StickyNote className="w-4 h-4 mx-auto text-neon-orange" />
            </div>
          ) : (
            <span className="text-muted-foreground text-xs">—</span>
          )}
        </TableCell>
      )}

      {visibleColumns.abstract && (
        <TableCell className="text-xs text-muted-foreground">
          {truncateText(pub.abstract, 100)}
        </TableCell>
      )}

      <TableCell onClick={(e) => e.stopPropagation()}>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button aria-label={`actions for ${pub.title}`} variant="ghost" size="icon" className="h-8 w-8">
              <MoreVertical className="w-4 h-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48 max-sm:[&_[role=menuitem]]:min-h-10">
            {onOpen && (
              <DropdownMenuItem onClick={() => onOpen(pub)}>
                <Edit className="w-4 h-4 mr-2" />
                {primaryActionLabel}
              </DropdownMenuItem>
            )}
            {onCheckSync && (
              <DropdownMenuItem onClick={() => onCheckSync(pub)} disabled={syncLoading || syncCooldown > 0 || !pub.doi}>
                <LoadingIcon className={`w-4 h-4 mr-2 ${syncLoading ? 'animate-spin' : ''}`} />
                {syncCooldown > 0 ? `sync cooldown ${syncCooldown}s` : 'sync details'}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => onExportBibtex(pub)}>
              <Download className="w-4 h-4 mr-2" />
              export bibtex
            </DropdownMenuItem>
            {onDelete && !shared && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => onDelete(pub)}
                  className="text-destructive dark:text-rose-300 focus:bg-destructive focus:text-destructive-foreground dark:focus:text-destructive-foreground"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  {isVaultContext ? 'remove from vault' : 'delete'}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  );
}));
PublicationTableRow.displayName = 'PublicationTableRow';
