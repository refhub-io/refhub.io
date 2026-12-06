import { MobileMenuButton } from '@/components/layout/MobileMenuButton';
import { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, memo, forwardRef } from 'react';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { Publication, Tag, Vault } from '@/types/database';
import { PublicationCard } from './PublicationCard';
import { PublicationTable } from './PublicationTable';
import { applyFilters } from './FilterBuilder';
import type { FilterField, PublicationFilter } from '@/types/filters';
import { ViewSettings, ViewMode, VisibleColumns, DEFAULT_VISIBLE_COLUMNS } from './ViewSettings';
import type { PublicColumns } from '@/hooks/usePublicColumns';
import type { PagedListSource } from '@/lib/vaultPaging';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useViewSettingsPersistence } from '@/hooks/useViewSettingsPersistence';
import type { SortField, SortDirection } from '@/types/sorting';
import { comparePublications, SORT_FIELD_OPTIONS } from '@/lib/publicationSort';
import { QRCodeDialog } from '@/components/vaults/QRCodeDialog';
import { TagManager } from '@/components/tags/TagManager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NotificationDropdown } from '@/components/notifications/NotificationDropdown';
import { PersistentFilterBuilder } from './PersistentFilterBuilder';
import { useKeyboardNavigation, useHotkeys } from '@/hooks/useKeyboardNavigation';
import { KbdFooterHint, KbdHint, SearchKbdHint } from '@/components/ui/KbdHint';
import { getShortcut } from '@/config/kbd.config';
import { useKeyboardContext } from '@/contexts/KeyboardContext';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { SharedPublicationInfo } from '@/lib/sharedPublications';
import { DraggablePublication, PublicationDragHandle } from '@/components/dnd/DraggablePublication';
import {
  Plus,
  Search,
  Download,
  SortAsc,
  CheckSquare,
  Square,
  Sparkles,
  BarChart3,
  Settings,
  MoreVertical,
  Tags,
  Telescope,
  Loader2 as LoadingIcon,
  CopyCheck,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const EMPTY_STRING_ARRAY: string[] = [];

interface PublicationListProps {
  publications: Publication[];
  tags: Tag[];
  vaults: Vault[];
  publicationTagsMap: Record<string, string[]>;
  publicationVaultsMap?: Record<string, string[]>; // Map of publication IDs to vault IDs
  relationsCountMap: Record<string, number>;
  selectedVault: Vault | null;
  /** Overrides the default "all_papers" title (and "distinct paper" count
   * label) shown when there's no selectedVault — e.g. a smart collection's
   * name, so the header doesn't misleadingly claim to show all papers. */
  listTitle?: string;
  vaultOwnerName?: string; // Display owner name next to item count
  isVaultContext?: boolean; // If true, shows "remove from vault" instead of "delete"
  onAddPublication?: () => void;
  onFindDuplicates?: () => void;
  onEditPublication?: (pub: Publication) => void;
  onOpenPublication?: (pub: Publication) => void;
  publicationActionLabel?: string;
  onDeletePublication?: (pub: Publication) => void;
  onDeletePublications?: (pubs: Publication[]) => void;
  /** Papers here because a vault was shared with the user, by id: they get a cue, can't be
   * deleted from this list, and are read-only for a viewer. */
  sharedPublications?: Record<string, SharedPublicationInfo>;
  onExportBibtex: (pubs: Publication[]) => void;
  onDiscoverRelated?: (pubs: Publication[]) => void;
  onDiscoverByTopic?: () => void;
  onMobileMenuOpen: () => void;
  onOpenGraph?: () => void;
  onEditVault?: (vault: Vault) => void;
  onVaultUpdate?: () => void;
  // Tag management props (optional - only shown if canEdit is true)
  canEditTags?: boolean;
  onUpdateTag?: (tagId: string, updates: Partial<Tag>) => Promise<Tag | null>;
  onDeleteTag?: (tagId: string) => Promise<{ success: boolean; error?: Error }>;
  onCreateTag?: (name: string, parentId?: string) => Promise<Tag | null>;
  driveUrlsMap?: Record<string, string | null>;
  driveLoading?: boolean;
  syncDiffCounts?: Record<string, number>;
  syncLoadingIds?: Set<string>;
  syncCooldowns?: Record<string, number>;
  onCheckPublicationSync?: (pub: Publication) => void;
  onUpdateReadingState?: (pub: Publication, patch: Partial<Pick<Publication, 'reading_state' | 'important'>>) => void;
  isLoadingPublications?: boolean;
  loadingMessage?: string;
  /** Disables dragging papers onto sidebar vaults — set when the viewer
   * can't add content here (e.g. a read-only shared vault). */
  dragDisabled?: boolean;
  /** Restricts the filter panel's field picker to this subset — e.g. hiding
   * the owner's private/personal fields (notes, reading state, important)
   * on a public, read-only view. Omit for the full field list. */
  /** The properties to show and their defaults, when a page keeps its own (public pages: usePublicColumns). */
  columns?: PublicColumns;
  /**
   * Server mode (#295): the papers come a page at a time, already searched, filtered and sorted
   * on the server. The list reports its search, filters and sort, asks for more near the end, and
   * shows the source's totals.
   */
  paged?: PagedListSource;
  /** Called when the list needs publicationVaultsMap (vault chips shown, or a vault filter), for pages that load it on demand. */
  onNeedsVaultMap?: () => void;
  filterableFields?: FilterField[];
}

export function PublicationList({
  publications,
  tags,
  vaults,
  publicationTagsMap,
  publicationVaultsMap,
  relationsCountMap,
  selectedVault,
  listTitle,
  vaultOwnerName,
  isVaultContext = false,
  onAddPublication,
  onFindDuplicates,
  onEditPublication,
  onOpenPublication,
  publicationActionLabel = 'edit',
  onDeletePublication,
  onDeletePublications,
  sharedPublications,
  onExportBibtex,
  onDiscoverRelated,
  onDiscoverByTopic,
  onMobileMenuOpen,
  onOpenGraph,
  onEditVault,
  onVaultUpdate,
  canEditTags,
  onUpdateTag,
  onDeleteTag,
  onCreateTag,
  driveUrlsMap,
  driveLoading,
  syncDiffCounts = {},
  syncLoadingIds = new Set(),
  syncCooldowns = {},
  onCheckPublicationSync,
  onUpdateReadingState,
  isLoadingPublications = false,
  loadingMessage = 'hang_on_getting_your_papers',
  dragDisabled = false,
  columns,
  paged,
  onNeedsVaultMap,
  filterableFields,
}: PublicationListProps) {
  const openPublication = onOpenPublication || onEditPublication;
  const [searchQuery, setSearchQuery] = useState('');
  const [isTagManagerOpen, setIsTagManagerOpen] = useState(false);
  const [sortDropdownOpen, setSortDropdownOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const listContainerRef = useRef<HTMLDivElement>(null);

  const { setActiveContext } = useKeyboardContext();

  const releaseToolbarFocus = useCallback(() => {
    requestAnimationFrame(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      listContainerRef.current?.focus();
      setActiveContext('publication-list');
    });
  }, [setActiveContext]);

  const handleToolbarCloseAutoFocus = useCallback((event: Event) => {
    event.preventDefault();
    releaseToolbarFocus();
  }, [releaseToolbarFocus]);

  // manage_tags is explicitly vault-scoped ("Rename or delete tags in this
  // vault" -- deletion cascades globally by tag id, with no vault_id
  // filter) but `tags` now also carries the signed-in user's personal
  // (vault_id IS NULL) tags for display purposes (issue #233). Personal
  // tags must never reach this control: deleting one here would delete it
  // -- and untag every paper that uses it -- everywhere, not just this
  // vault; a vault-scoped tag whose parent is a personal one would also be
  // invisible (RLS-blocked) to other collaborators, and TagManager's own
  // child-count traversal has no cycle guard for a missing parent.
  const vaultScopedTagsOnly = useMemo(() => tags.filter((t) => t.vault_id != null), [tags]);

  // Calculate tag usage counts
  const tagUsageCounts = useMemo(() => {
    // Paged: the server's counts over the whole vault, not the loaded papers'.
    if (paged?.tagCounts) return new Map(Object.entries(paged.tagCounts));
    const counts = new Map<string, number>();
    Object.values(publicationTagsMap).forEach(tagIds => {
      tagIds.forEach(tagId => {
        counts.set(tagId, (counts.get(tagId) || 0) + 1);
      });
    });
    return counts;
  }, [publicationTagsMap, paged?.tagCounts]);

  const {
    viewMode: persistedViewMode,
    visibleColumns: persistedVisibleColumns,
    sortBy: persistedSortBy,
    sortDirection: persistedSortDirection,
    filters: persistedFilters,
    updateViewMode,
    updateVisibleColumns,
    updateSortBy,
    updateFilters
  } = useViewSettingsPersistence();

  const [viewMode, setViewMode] = useState<ViewMode>(persistedViewMode);
  const [ownColumns, setOwnColumns] = useState<VisibleColumns>(persistedVisibleColumns);
  // Public pages keep their own properties (columns); the user's own views share the persisted ones.
  const visibleColumns = columns?.visibleColumns ?? ownColumns;
  const setVisibleColumns = columns?.setVisibleColumns ?? setOwnColumns;
  // Use the persisted value as initial state for sortBy
  const [sortBy, setSortBy] = useState<SortField>(persistedSortBy);
  const [sortDirection, setSortDirection] = useState<SortDirection>(persistedSortDirection);
  const [filters, setFilters] = useState<PublicationFilter[]>(persistedFilters);

  // Sync local state with persisted state when it changes
  useEffect(() => {
    setFilters(persistedFilters);
  }, [persistedFilters]);

  const needsVaultMap = visibleColumns.vault || filters.some((filter) => filter.field === 'vault');
  useEffect(() => {
    if (needsVaultMap) onNeedsVaultMap?.();
  }, [needsVaultMap, onNeedsVaultMap]);

  // Update persisted settings when local state changes
  useEffect(() => {
    updateViewMode(viewMode);
  }, [viewMode, updateViewMode]);

  useEffect(() => {
    updateVisibleColumns(ownColumns);
  }, [ownColumns, updateVisibleColumns]);

  useEffect(() => {
    updateSortBy(sortBy, sortDirection);
  }, [sortBy, sortDirection, updateSortBy]);

  useEffect(() => {
    updateFilters(filters);
  }, [filters, updateFilters]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Paged: the server has searched, filtered and sorted; report the query when it changes.
  const debouncedSearch = useDebouncedValue(searchQuery, 250);
  const onPagedQueryChange = paged?.onQueryChange;
  useEffect(() => {
    onPagedQueryChange?.({ search: debouncedSearch, filters: persistedFilters, sortBy, sortDirection });
  }, [onPagedQueryChange, debouncedSearch, persistedFilters, sortBy, sortDirection]);

  // Apply search filter
  const searchFiltered = paged ? publications : publications.filter((pub) => {
    if (!searchQuery) return true;
    const searchLower = searchQuery.toLowerCase();
    return (
      pub.title.toLowerCase().includes(searchLower) ||
      pub.authors.some((a) => a.toLowerCase().includes(searchLower)) ||
      pub.journal?.toLowerCase().includes(searchLower)
    );
  });

  // Apply custom filters
  const customFiltered = paged ? searchFiltered : applyFilters(searchFiltered, persistedFilters, publicationTagsMap, publicationVaultsMap || {});

  // Apply sorting
  const filteredPublications = paged ? customFiltered : customFiltered.sort((a, b) => comparePublications(a, b, sortBy, sortDirection));
  // Paged: every match, loaded or not.
  const matchCount = paged ? paged.total : filteredPublications.length;

  // Only the cards on screen (and a few either side) are in the DOM: a library of hundreds of
  // papers used to mount every card at once, which held the main thread for seconds. The table
  // view virtualizes its own rows, inside its own scroll area. Either view puts its
  // scrollToIndex here, for keyboard navigation to reach cards that aren't mounted.
  const scrollToIndexRef = useRef<((index: number) => void) | null>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  // Where the cards start in the document, and the height of the sticky header over them.
  const [cardsOffset, setCardsOffset] = useState(0);
  const [stickyHeaderHeight, setStickyHeaderHeight] = useState(0);
  // The document scrolls, not the list's own container: every page puts the list in a
  // min-h-screen layout, so the container grows to fit and never scrolls itself.
  const cardsVirtualizer = useWindowVirtualizer({
    count: viewMode === 'cards' ? filteredPublications.length : 0,
    estimateSize: () => 200,
    overscan: 6,
    scrollMargin: cardsOffset,
    scrollPaddingStart: stickyHeaderHeight,
    getItemKey: (index) => filteredPublications[index]?.id ?? index,
  });
  const hasCards = viewMode === 'cards' && filteredPublications.length > 0;
  // Paged: the next page loads as the last loaded cards come into view.
  const lastVisibleCard = cardsVirtualizer.getVirtualItems().at(-1)?.index ?? -1;
  const pagedLoadMore = paged?.hasMore && !paged.loadingMore ? paged.loadMore : undefined;
  useEffect(() => {
    if (pagedLoadMore && viewMode === 'cards' && filteredPublications.length > 0 && lastVisibleCard >= filteredPublications.length - 15) pagedLoadMore();
  }, [pagedLoadMore, viewMode, lastVisibleCard, filteredPublications.length]);
  useLayoutEffect(() => {
    const cards = cardsRef.current;
    if (!hasCards || !cards) return;
    // The header above the cards changes height (filters, the selection bar), and so does the
    // window; both resize the body.
    const measure = () => {
      setCardsOffset(cards.getBoundingClientRect().top + window.scrollY);
      setStickyHeaderHeight(headerRef.current?.getBoundingClientRect().height ?? 0);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [hasCards]);
  useEffect(() => {
    if (viewMode !== 'cards') return;
    scrollToIndexRef.current = (index) => cardsVirtualizer.scrollToIndex(index, { align: 'auto' });
  }, [viewMode, cardsVirtualizer]);

  // Handler for table header sort clicks and the sort dropdown — shared so both
  // surfaces agree on each field's default direction (SORT_FIELD_OPTIONS).
  const handleTableSort = useCallback((field: SortField) => {
    if (sortBy === field) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      const defaultDirection = SORT_FIELD_OPTIONS.find((o) => o.field === field)?.defaultDirection ?? 'asc';
      setSortDirection(defaultDirection);
    }
  }, [sortBy]);

  // ─── Keyboard navigation ─────────────────────────────────────────────────
  // kbNav is declared first so toggleSelection/selectAll can use it as the
  // single source of truth for selection, eliminating the dual-state problem.
  const kbContext = viewMode === 'table' ? 'publication-table' as const : 'publication-list' as const;
  const itemIds = useMemo(() => filteredPublications.map((p) => p.id), [filteredPublications]);

  const handleKbOpen = useCallback(
    (id: string) => {
      const pub = filteredPublications.find((p) => p.id === id);
      if (pub && openPublication) openPublication(pub);
    },
    [filteredPublications, openPublication],
  );

  const handleKbDelete = useCallback(
    (ids: string[]) => {
      const pubs = publications.filter((p) => ids.includes(p.id));
      if (pubs.length === 0) return;
      if (onDeletePublications) {
        onDeletePublications(pubs);
      } else if (onDeletePublication) {
        onDeletePublication(pubs[0]);
      }
    },
    [publications, onDeletePublication, onDeletePublications],
  );

  const handleKbToggleView = useCallback(() => {
    setViewMode((prev) => (prev === 'cards' ? 'table' : 'cards'));
    setFilterOpen(false);
    setSortDropdownOpen(false);
    setPropertiesOpen(false);
    releaseToolbarFocus();
  }, [releaseToolbarFocus]);

  const handleKbExport = useCallback(
    (ids: string[]) => {
      const pubs = publications.filter((p) => ids.includes(p.id));
      if (pubs.length > 0) onExportBibtex(pubs);
    },
    [publications, onExportBibtex],
  );

  // Stable single-publication export handlers — an inline `(pub) => onExportBibtex([pub])`
  // here would get a new identity every render, defeating PublicationTableRow/
  // PublicationCard's memoization on every dnd-kit drag-frame re-render.
  const handleExportSingleBibtex = useCallback(
    (pub: Publication) => onExportBibtex([pub]),
    [onExportBibtex],
  );

  const selectAllRef = useRef<(() => void) | null>(null);
  const kbNav = useKeyboardNavigation({
    context: kbContext,
    itemIds,
    onOpen: handleKbOpen,
    onDelete: handleKbDelete,
    onToggleView: handleKbToggleView,
    onExport: handleKbExport,
    activateOnMount: true,
    bootstrapOnNav: true,
    appWideShortcuts: true,
    resetKey: selectedVault?.id ?? 'all_papers',
    scrollToIndex: (index) => scrollToIndexRef.current?.(index),
    // Paged: Ctrl+A loads every page first, like the select-all button (selectAll, below).
    onSelectAll: paged ? () => selectAllRef.current?.() : undefined,
  });

  // kbNav.selectedIds is the single source of truth for selection.
  // Both keyboard (Space) and click-based selection update kbNav directly.
  const selectedIds = kbNav.selectedIds;

  const toggleSelection = useCallback((id: string) => {
    kbNav.setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kbNav.setSelectedIds]);

  // Paged: selecting all first loads every remaining page, then selects them all.
  const [selectAllWhenLoaded, setSelectAllWhenLoaded] = useState(false);
  useEffect(() => {
    if (!selectAllWhenLoaded || paged?.hasMore) return;
    setSelectAllWhenLoaded(false);
    kbNav.setSelectedIds(new Set(filteredPublications.map((p) => p.id)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectAllWhenLoaded, paged?.hasMore, filteredPublications]);

  const selectAll = useCallback(() => {
    const allFilteredSelected =
      filteredPublications.length > 0 &&
      !paged?.hasMore &&
      filteredPublications.every((p) => kbNav.selectedIds.has(p.id));
    if (allFilteredSelected) {
      kbNav.clearSelection();
    } else if (paged?.hasMore) {
      setSelectAllWhenLoaded(true);
      void paged.loadAll();
    } else {
      kbNav.setSelectedIds(new Set(filteredPublications.map((p) => p.id)));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredPublications, kbNav.selectedIds, kbNav.clearSelection, kbNav.setSelectedIds, paged]);
  selectAllRef.current = selectAll;

  const selectedPublications = filteredPublications.filter((p) => selectedIds.has(p.id));


  // Meta+K / Ctrl+K → focus search (registered through keyboard system).
  // Escape always closes the currently active toolbar/search affordance first,
  // without disturbing the other shortcuts that now work app-wide.
  useHotkeys(
    'global',
    [
      {
        combo: getShortcut('global', 'quickSearch').combo,
        description: getShortcut('global', 'quickSearch').description,
        handler: (e) => {
          e.preventDefault();
          searchInputRef.current?.focus();
          return true;
        },
        allowInInput: true,
      },
      {
        combo: 'Escape',
        description: 'Close active search or popup',
        handler: () => {
          if (document.activeElement === searchInputRef.current) {
            if (searchQuery) setSearchQuery('');
            releaseToolbarFocus();
            return true;
          }

          if (propertiesOpen) {
            setPropertiesOpen(false);
            releaseToolbarFocus();
            return true;
          }

          if (sortDropdownOpen) {
            setSortDropdownOpen(false);
            releaseToolbarFocus();
            return true;
          }

          if (filterOpen) {
            setFilterOpen(false);
            releaseToolbarFocus();
            return true;
          }

          return false;
        },
        allowInInput: true,
      },
    ],
    [filterOpen, propertiesOpen, searchQuery, sortDropdownOpen],
  );

  // Publication page shortcuts are unique app-wide; register them as appWide so
  // stale activeContext never forces a click before f/s/p/r work. The keyboard
  // provider still blocks them while typing in editable fields and while modal
  // contexts are active.
  useHotkeys(
    kbContext,
    [
      {
        combo: 'p',
        description: 'Show properties popup',
        appWide: true,
        handler: (e) => {
          e.preventDefault();
          releaseToolbarFocus();
          setPropertiesOpen((prev) => !prev);
          setFilterOpen(false);
          setSortDropdownOpen(false);
          return true;
        },
      },
      {
        combo: 'f',
        description: 'Show filter popup',
        appWide: true,
        handler: (e) => {
          e.preventDefault();
          releaseToolbarFocus();
          setFilterOpen((prev) => !prev);
          setSortDropdownOpen(false);
          setPropertiesOpen(false);
          return true;
        },
      },
      {
        combo: 's',
        description: 'Show sort popup',
        appWide: true,
        handler: (e) => {
          e.preventDefault();
          releaseToolbarFocus();
          setSortDropdownOpen((prev) => !prev);
          setFilterOpen(false);
          setPropertiesOpen(false);
          return true;
        },
      },
      {
        combo: 'r',
        description: 'Discover related papers',
        appWide: true,
        handler: (e) => {
          if (!onDiscoverRelated || selectedPublications.length === 0) return false;
          e.preventDefault();
          onDiscoverRelated(selectedPublications);
          return true;
        },
      },
    ],
    [kbContext, onDiscoverRelated, releaseToolbarFocus, selectedPublications],
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-x-hidden">
      {/* Header */}
      <header ref={headerRef} className="bg-card/50 backdrop-blur-xl border-b-2 border-border px-3 sm:px-4 lg:px-8 py-3 sm:py-4 shrink-0 sticky top-0 z-10">
        <div className="flex items-center gap-2 sm:gap-3">
          <MobileMenuButton 
            onClick={onMobileMenuOpen}
            className="shrink-0"
          />

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              {selectedVault && (
                <div 
                  className="w-4 h-4 rounded-md shrink-0 shadow-sm"
                  style={{ backgroundColor: selectedVault.color }}
                />
              )}
              <h1 className="text-lg sm:text-xl lg:text-2xl font-bold truncate font-mono leading-none">
                {selectedVault ? selectedVault.name : listTitle ? (
                  <span className="text-gradient">{listTitle}</span>
                ) : (
                  <>
                    // <span className="text-gradient">all_papers</span>
                  </>
                )}
              </h1>
              {selectedVault && (
                <QRCodeDialog vault={selectedVault} onVaultUpdate={onVaultUpdate} />
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1 font-mono truncate leading-none">
              {vaultOwnerName && (
                <span>by {vaultOwnerName} • </span>
              )}
              {matchCount} {selectedVault || listTitle ? 'item' : 'distinct paper'}{matchCount !== 1 ? 's' : ''}
              {persistedFilters.length > 0 && (
                <span className="text-primary"> • {persistedFilters.length} filter{persistedFilters.length !== 1 ? 's' : ''}</span>
              )}
              {selectedIds.size > 0 && (
                <span className="text-neon-green"> • {selectedIds.size} selected</span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <NotificationDropdown />

            {/* Visible buttons on larger screens */}
            {onOpenGraph && (
              <Button 
                onClick={onOpenGraph} 
                variant="outline" 
                className="h-9 font-mono hidden lg:flex"
              >
                <BarChart3 className="w-4 h-4 mr-2" />
                vault_analytics
              </Button>
            )}

            {selectedVault && onEditVault && (
              <Button 
                onClick={() => onEditVault(selectedVault)} 
                variant="outline" 
                data-onboarding-target="vault-settings"
                className="h-9 font-mono hidden lg:flex"
              >
                <Settings className="w-4 h-4 mr-2" />
                vault_settings
                <KbdHint shortcut={getShortcut('global', 'vaultSettings').combo} size="xs" className="ml-2" />
              </Button>
            )}

            {/* Tag Manager - only shown when canEditTags and handlers are provided */}
            {canEditTags && onUpdateTag && onDeleteTag && (
              <Sheet open={isTagManagerOpen} onOpenChange={setIsTagManagerOpen}>
                <SheetTrigger asChild>
                  <Button 
                    variant="outline" 
                    className="h-9 font-mono hidden lg:flex"
                  >
                    <Tags className="w-4 h-4 mr-2" />
                    manage_tags
                  </Button>
                </SheetTrigger>
                <SheetContent className="w-[400px] sm:w-[540px]">
                  <SheetHeader>
                    <SheetTitle className="font-mono">manage_tags()</SheetTitle>
                    <SheetDescription>
                      Rename or delete tags in this vault. Deleting a tag will untag publications but won't delete them.
                    </SheetDescription>
                  </SheetHeader>
                  <div className="mt-6 max-h-[calc(100vh-200px)] overflow-y-auto">
                    <TagManager
                      tags={vaultScopedTagsOnly}
                      canEdit={canEditTags}
                      onUpdateTag={onUpdateTag}
                      onDeleteTag={onDeleteTag}
                      onCreateTag={onCreateTag}
                      tagUsageCounts={tagUsageCounts}
                    />
                  </div>
                </SheetContent>
              </Sheet>
            )}

            {/* Mobile dropdown — secondary action, not the primary CTA, so it stays outline like manage_tags */}
            {(onOpenGraph || (selectedVault && onEditVault) || (canEditTags && onUpdateTag && onDeleteTag) || onFindDuplicates) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" className="h-9 w-9 lg:hidden" title="More actions">
                    <MoreVertical className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="font-mono">
                  {onOpenGraph && (
                    <DropdownMenuItem onClick={onOpenGraph}>
                      <BarChart3 className="w-4 h-4 mr-2" />
                      vault_analytics
                    </DropdownMenuItem>
                  )}
                  {selectedVault && onEditVault && (
                    <DropdownMenuItem onClick={() => onEditVault(selectedVault)}>
                      <Settings className="w-4 h-4 mr-2" />
                      vault_settings
                    </DropdownMenuItem>
                  )}
                  {canEditTags && onUpdateTag && onDeleteTag && (
                    <DropdownMenuItem onClick={() => setIsTagManagerOpen(true)}>
                      <Tags className="w-4 h-4 mr-2" />
                      manage_tags
                    </DropdownMenuItem>
                  )}
                  {onFindDuplicates && (
                    <DropdownMenuItem onClick={onFindDuplicates}>
                      <CopyCheck className="w-4 h-4 mr-2" />
                      find_duplicates
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {onFindDuplicates && (
              <Button onClick={onFindDuplicates} variant="outline" className="hidden h-9 font-mono lg:inline-flex lg:w-auto lg:px-3">
                <CopyCheck className="w-4 h-4 mr-2" />
                <span>find_duplicates</span>
              </Button>
            )}

            {onAddPublication && (
              <Button onClick={onAddPublication} variant="glow" data-onboarding-target="add-paper" className="h-9 w-9 sm:w-auto sm:px-3 font-mono">
                <Plus className="w-4 h-4 sm:mr-2" />
                <span className="hidden sm:inline">add_paper</span>
              </Button>
            )}
          </div>
        </div>

        {/* Search, filters and view settings */}
        <div className="mt-4 sm:mt-5 flex flex-row flex-wrap gap-2 sm:gap-3 items-center">
          {/* Search input — left side, grows to fill available space */}
          <div className="relative w-full sm:flex-1 sm:min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              ref={searchInputRef}
              type="text"
              placeholder="search_papers..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={cn("pl-10 h-9 font-mono", !searchQuery && "md:pr-16")}
            />
            <SearchKbdHint hidden={!!searchQuery} />
          </div>

          {/* Below sm, the search input takes the full row width and pushes every
              control here onto its own line; keep them on one scrollable line
              instead of wrapping. sm:contents drops this wrapper from the box
              model so the controls rejoin the outer flex-wrap row as before. */}
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-thin pb-1 sm:contents">

          {/* Filter button with shortcut hint */}
          <div className="flex items-center">
            <KbdHint shortcut="f" size="xs" className="hidden md:inline-flex mr-1" />
            <div className={cn(
              "relative overflow-visible",
              persistedFilters.length > 0 && 'bg-primary/10 border-primary/30 rounded-md'
            )}>
              <PersistentFilterBuilder
                tags={tags}
                vaults={vaults}
                onFiltersChange={setFilters}
                open={filterOpen}
                onOpenChange={setFilterOpen}
                onCloseAutoFocus={handleToolbarCloseAutoFocus}
                filterableFields={filterableFields}
              />
              {persistedFilters.length > 0 && (
                <span className="absolute -top-1 -right-1 w-2 h-2 bg-primary rounded-full z-10"></span>
              )}
            </div>
          </div>

          {/* Sort button with shortcut hint */}
          <div className="flex items-center">
            <KbdHint shortcut="s" size="xs" className="hidden md:inline-flex mr-1" />
            <div className="relative overflow-visible">
              <DropdownMenu open={sortDropdownOpen} onOpenChange={setSortDropdownOpen}>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className={cn(
                      "h-9 w-9 relative overflow-visible",
                      sortBy !== 'created' && 'bg-primary/10 border-primary/30'
                    )}
                    title={`Sorting by: ${sortBy.replace('_', ' ')}`}
                  >
                    <SortAsc className="w-4 h-4" />
                    {sortBy !== 'created' && (
                      <span className="absolute -top-1 -right-1 w-2 h-2 bg-primary rounded-full z-10"></span>
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="font-mono" onCloseAutoFocus={handleToolbarCloseAutoFocus}>
                  {SORT_FIELD_OPTIONS.map((option) => {
                    const isActive = sortBy === option.field;
                    return (
                      <DropdownMenuItem
                        key={option.field}
                        onClick={() => handleTableSort(option.field)}
                        className="justify-between gap-4"
                      >
                        <span>{option.label}</span>
                        {isActive ? (
                          sortDirection === 'asc' ? (
                            <ArrowUp className="w-3 h-3 text-primary" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-primary" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-30" />
                        )}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {/* View toggle and properties — hints rendered adjacent to each control inside ViewSettings */}
          <ViewSettings
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            visibleColumns={visibleColumns}
            onVisibleColumnsChange={setVisibleColumns}
            isViewModeChanged={viewMode !== 'cards'}
            isVisibleColumnsChanged={JSON.stringify(visibleColumns) !== JSON.stringify(columns?.defaults ?? DEFAULT_VISIBLE_COLUMNS)}
            viewHint={<KbdHint shortcut="v" size="xs" className="hidden md:inline-flex" />}
            propertiesHint={<KbdHint shortcut="p" size="xs" className="hidden md:inline-flex" />}
            propertiesOpen={propertiesOpen}
            onPropertiesOpenChange={setPropertiesOpen}
            onPropertiesCloseAutoFocus={handleToolbarCloseAutoFocus}
          />

          {selectedIds.size > 0 && onDiscoverRelated && (
            <div className="flex items-center">
              <KbdHint shortcut="r" size="xs" className="hidden md:inline-flex mr-1" />
              <Button
                variant="outline"
                size="icon"
                onClick={() => onDiscoverRelated(selectedPublications)}
                className="h-9 w-9 sm:w-auto sm:px-3 font-mono"
              >
                <Telescope className="w-4 h-4 sm:mr-2" />
                <span className="hidden sm:inline">discover_related</span>
              </Button>
            </div>
          )}

          {filteredPublications.length > 0 && (
            <div className="flex items-center">
              <KbdHint
                shortcut={selectedIds.size > 0 ? 'Ctrl+D' : 'Ctrl+A'}
                size="xs"
                className="hidden md:inline-flex mr-1"
              />
              <Button
                variant="outline"
                size="icon"
                className="h-9 w-9"
                onClick={selectAll}
                title={selectedIds.size === matchCount ? 'deselect_all' : 'select_all'}
              >
                {selectedIds.size === matchCount ? (
                  <CheckSquare className="w-4 h-4 text-neon-green" />
                ) : (
                  <Square className="w-4 h-4" />
                )}
              </Button>
            </div>
          )}

          {selectedIds.size > 0 && (
            <div className="flex items-center">
              <KbdHint shortcut="Ctrl+E" size="xs" className="hidden md:inline-flex mr-1" />
              <Button
                variant="accent"
                size="icon"
                onClick={() => onExportBibtex(selectedPublications)}
                className="h-9 w-9 lg:w-auto lg:px-3 font-mono"
              >
                <Download className="w-4 h-4 lg:mr-2" />
                <span className="hidden lg:inline font-mono">export({selectedIds.size})</span>
              </Button>
            </div>
          )}
          </div>
        </div>
      </header>

      {/* Keyboard navigation hint bar */}
      {filteredPublications.length > 0 && (
        <KbdFooterHint className="shrink-0 hidden md:flex" />
      )}

      {/* Publication list */}
      <div
        ref={listContainerRef}
        className="flex-1 overflow-y-auto scrollbar-thin overflow-x-hidden p-3 sm:p-4 lg:p-8 pb-[calc(1rem+env(safe-area-inset-bottom))] outline-none"
        data-onboarding-target="publication-content"
        {...kbNav.containerProps}
      >
        {filteredPublications.length === 0 ? (
          isLoadingPublications ? (
            <div className="flex flex-col items-center justify-center py-20 text-center" role="status" aria-live="polite">
              <div className="w-20 h-20 rounded-3xl bg-gradient-primary flex items-center justify-center mb-6 shadow-lg glow-purple">
                <LoadingIcon className="w-10 h-10 text-white animate-spin" />
              </div>
              <h3 className="text-2xl font-bold mb-2 font-mono">
                {loadingMessage}
              </h3>
              <p className="text-muted-foreground max-w-sm mb-8 font-mono text-sm">
                // fetching_your_research_collection
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="w-20 h-20 rounded-3xl bg-gradient-primary flex items-center justify-center mb-6 shadow-lg glow-purple">
                <Sparkles className="w-10 h-10 text-white" />
              </div>
              <h3 className="text-2xl font-bold mb-2 font-mono">
                {searchQuery || filters.length > 0 ? 'no_results_found' : 'no_papers_yet'}
              </h3>
              <p className="text-muted-foreground max-w-sm mb-8 font-mono text-sm">
                {searchQuery || filters.length > 0
                  ? '// try_adjusting_your_search_or_filters'
                  : '// add_your_first_paper_to_start_building_your_library'}
              </p>
              {!searchQuery && filters.length === 0 && (
                <div className="flex flex-col sm:flex-row items-center gap-3">
                  {onAddPublication && (
                    <Button onClick={onAddPublication} variant="glow" data-onboarding-target="add-paper" className="font-mono">
                      <Plus className="w-4 h-4 mr-2" />
                      add_your_first_paper
                    </Button>
                  )}
                  {onDiscoverByTopic && (
                    <Button onClick={onDiscoverByTopic} variant="outline" className="font-mono">
                      <Telescope className="w-4 h-4 mr-2" />
                      discover_by_topic
                    </Button>
                  )}
                </div>
              )}
            </div>
          )
        ) : viewMode === 'table' ? (
          <PublicationTable
            publications={filteredPublications}
            onEndReached={pagedLoadMore}
            tags={tags}
            vaults={vaults}
            publicationTagsMap={publicationTagsMap}
            publicationVaultsMap={publicationVaultsMap}
            relationsCountMap={relationsCountMap}
            selectedIds={selectedIds}
            visibleColumns={visibleColumns}
            isVaultContext={isVaultContext}
            dragDisabled={dragDisabled}
            onToggleSelect={toggleSelection}
            onOpen={openPublication}
            primaryActionLabel={publicationActionLabel}
            onDelete={onDeletePublication}
            sharedPublications={sharedPublications}
            onExportBibtex={handleExportSingleBibtex}
            sortBy={sortBy}
            sortDirection={sortDirection}
            onSort={handleTableSort}
            focusedIndex={kbNav.focusedIndex}
            kbItemProps={kbNav.itemProps}
            driveUrlsMap={driveUrlsMap}
            driveLoading={driveLoading}
            syncDiffCounts={syncDiffCounts}
            syncLoadingIds={syncLoadingIds}
            syncCooldowns={syncCooldowns}
            onCheckSync={onCheckPublicationSync}
            onUpdateReadingState={onUpdateReadingState}
            scrollToIndexRef={scrollToIndexRef}
          />
        ) : (
          <div ref={cardsRef} className="relative max-w-4xl mx-auto" style={{ height: cardsVirtualizer.getTotalSize() }}>
            {cardsVirtualizer.getVirtualItems().map((item) => {
              const index = item.index;
              const pub = filteredPublications[index];
              const isSelected = selectedIds.has(pub.id);
              const dragPublicationIds = isSelected && selectedIds.size > 1
                ? Array.from(selectedIds)
                : [pub.id];

              return (
                <div
                  key={item.key}
                  data-index={index}
                  ref={cardsVirtualizer.measureElement}
                  className="absolute left-0 top-0 w-full pb-3 sm:pb-4"
                  style={{ transform: `translateY(${item.start - cardsVirtualizer.options.scrollMargin}px)` }}
                >
                <DraggablePublication publicationId={pub.id} dragPublicationIds={dragPublicationIds} disabled={dragDisabled}>
                  {({ ref, listeners, attributes, isDragging }) => (
                    <PublicationCardRow
                      pub={pub}
                      index={index}
                      tags={tags}
                      tagIds={publicationTagsMap[pub.id] || EMPTY_STRING_ARRAY}
                      allTags={tags}
                      vaults={vaults}
                      publicationVaultIds={publicationVaultsMap?.[pub.id]}
                      relCount={relationsCountMap[pub.id] || 0}
                      isSelected={isSelected}
                      isFocused={kbNav.isFocused(index)}
                      visibleColumns={visibleColumns}
                      isVaultContext={isVaultContext}
                      toggleSelection={toggleSelection}
                      openPublication={openPublication}
                      primaryActionLabel={publicationActionLabel}
                      onDeletePublication={onDeletePublication}
                      shared={sharedPublications?.[pub.id]}
                      onExportBibtex={handleExportSingleBibtex}
                      driveUrl={driveUrlsMap ? (driveUrlsMap[pub.id] ?? null) : null}
                      driveLoading={driveLoading}
                      syncDiffCount={syncDiffCounts[pub.id]}
                      syncLoading={syncLoadingIds.has(pub.id)}
                      syncCooldownSeconds={syncCooldowns[pub.id] || 0}
                      onCheckPublicationSync={onCheckPublicationSync}
                      onUpdateReadingState={onUpdateReadingState}
                      kbItemProps={kbNav.itemProps}
                      ref={ref}
                      listeners={listeners}
                      attributes={attributes}
                      isDragging={isDragging}
                    />
                  )}
                </DraggablePublication>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ARIA live region for selection announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {selectedIds.size > 0 && `${selectedIds.size} item${selectedIds.size !== 1 ? 's' : ''} selected`}
      </div>
    </div>
  );
}

interface PublicationCardRowProps extends Omit<PublicationDragHandle, 'ref'> {
  pub: Publication;
  index: number;
  tags: Tag[];
  tagIds: string[];
  allTags: Tag[];
  vaults: Vault[];
  publicationVaultIds?: string[];
  relCount: number;
  isSelected: boolean;
  isFocused: boolean;
  visibleColumns: VisibleColumns;
  isVaultContext: boolean;
  toggleSelection: (id: string) => void;
  openPublication?: (pub: Publication) => void;
  primaryActionLabel: string;
  onDeletePublication?: (pub: Publication) => void;
  shared?: SharedPublicationInfo;
  onExportBibtex: (pub: Publication) => void;
  driveUrl: string | null;
  driveLoading?: boolean;
  syncDiffCount?: number;
  syncLoading?: boolean;
  syncCooldownSeconds: number;
  onCheckPublicationSync?: (pub: Publication) => void;
  onUpdateReadingState?: (pub: Publication, patch: Partial<Pick<Publication, 'reading_state' | 'important'>>) => void;
  kbItemProps: (index: number, id: string) => Record<string, unknown>;
}

// Memoized for the same reason as PublicationTableRow — dnd-kit re-renders
// every draggable/droppable consumer on the page on every pointer-move frame
// of any drag, so this boundary keeps that cheap for the card grid too.
const PublicationCardRow = memo(forwardRef<HTMLDivElement, PublicationCardRowProps>(function PublicationCardRow({
  pub,
  index,
  tags,
  tagIds,
  allTags,
  vaults,
  publicationVaultIds,
  relCount,
  isSelected,
  isFocused,
  visibleColumns,
  isVaultContext,
  toggleSelection,
  openPublication,
  primaryActionLabel,
  onDeletePublication,
  shared,
  onExportBibtex,
  driveUrl,
  driveLoading,
  syncDiffCount,
  syncLoading,
  syncCooldownSeconds,
  onCheckPublicationSync,
  onUpdateReadingState,
  kbItemProps,
  listeners,
  attributes,
  isDragging,
}, ref) {
  const pubTags = tags.filter((t) => tagIds.includes(t.id));

  return (
    <div
      ref={ref}
      {...listeners}
      {...attributes}
      className={cn(index < 10 && "animate-slide-up", isDragging && "opacity-40")}
      style={index < 10 ? { animationDelay: `${index * 50}ms` } : undefined}
      {...kbItemProps(index, pub.id)}
    >
      <PublicationCard
        publication={pub}
        tags={pubTags}
        allTags={allTags}
        vaults={vaults}
        publicationVaults={publicationVaultIds || EMPTY_STRING_ARRAY}
        relationsCount={relCount}
        isSelected={isSelected}
        isFocused={isFocused}
        visibleColumns={visibleColumns}
        isVaultContext={isVaultContext}
        onToggleSelect={() => toggleSelection(pub.id)}
        onOpen={openPublication ? () => openPublication(pub) : undefined}
        primaryActionLabel={primaryActionLabel}
        onDelete={onDeletePublication && !shared ? () => onDeletePublication(pub) : undefined}
        shared={shared}
        onExportBibtex={() => onExportBibtex(pub)}
        driveUrl={driveUrl}
        driveLoading={driveLoading}
        syncDiffCount={syncDiffCount}
        syncLoading={syncLoading}
        syncCooldownSeconds={syncCooldownSeconds}
        onCheckSync={onCheckPublicationSync ? () => onCheckPublicationSync(pub) : undefined}
        onUpdateReadingState={onUpdateReadingState && (!shared || shared.canEdit) ? (patch) => onUpdateReadingState(pub, patch) : undefined}
      />
    </div>
  );
}));
PublicationCardRow.displayName = 'PublicationCardRow';
