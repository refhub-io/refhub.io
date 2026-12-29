import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import { PublicationListSkeleton } from './PublicationListSkeleton';
import { MobileMenuButton } from '@/components/layout/MobileMenuButton';
import { useId, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, memo, forwardRef } from 'react';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { Publication, Tag, Vault } from '@/types/database';
import { PublicationCard } from './PublicationCard';
import { PublicationTable } from './PublicationTable';
import type { FilterField, PublicationFilter } from '@/types/filters';
import { ViewSettings, ViewMode, VisibleColumns, DEFAULT_VISIBLE_COLUMNS } from './ViewSettings';
import type { PublicColumns } from '@/hooks/usePublicColumns';
import type { PagedListSource } from '@/lib/vaultPaging';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useViewSettingsPersistence } from '@/hooks/useViewSettingsPersistence';
import type { SortField, SortDirection } from '@/types/sorting';
import { SORT_FIELD_OPTIONS } from '@/lib/publicationSort';
import { TagManager } from '@/components/tags/TagManager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NotificationDropdown } from '@/components/notifications/NotificationDropdown';
import { PersistentFilterBuilder } from './PersistentFilterBuilder';
import { useKeyboardNavigation, useHotkeys } from '@/hooks/useKeyboardNavigation';
import { KbdFooterHint, KbdHint, SearchKbdHint } from '@/components/ui/KbdHint';
import { ToolbarAction } from './ToolbarAction';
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
  SlidersHorizontal,
  X,
  SortAsc,
  CheckSquare,
  Square,
  BarChart3,
  Settings,
  MoreVertical,
  Tags,
  Telescope,
  CopyCheck,
  Network,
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
  /** Opens cascading citation expansion for the whole vault (its owner only). */
  onExpandVault?: () => void;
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
  /** Opens the app shell's sidebar on phones; left out (signed out, no sidebar), there's no menu button. */
  onMobileMenuOpen?: () => void;
  onOpenGraph?: () => void;
  onEditVault?: (vault: Vault) => void;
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
   * Where the papers come from (#295): a page at a time, already searched, filtered and sorted on
   * the server. The list reports its search, filters and sort, asks for more near the end, and
   * shows the source's totals.
   */
  paged: PagedListSource;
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
  onExpandVault,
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
  loadingMessage = 'loading_papers',
  dragDisabled = false,
  columns,
  paged,
  filterableFields,
}: PublicationListProps) {
  const openPublication = onOpenPublication || onEditPublication;
  const [searchQuery, setSearchQuery] = useState('');
  const [isTagManagerOpen, setIsTagManagerOpen] = useState(false);
  const viewOptionsId = useId();
  const [showViewOptions, setShowViewOptions] = useState(false);
  const [sortDropdownOpen, setSortDropdownOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const listContainerRef = useRef<HTMLDivElement>(null);

  const { setActiveContext } = useKeyboardContext();

  // The list's keyboard context (cards or table; set below once the view mode is known). Leaving the
  // toolbar hands the keys back to it: always 'publication-list' left the table's arrows dead.
  const kbContextRef = useRef<'publication-list' | 'publication-table'>('publication-list');
  const releaseToolbarFocus = useCallback(() => {
    requestAnimationFrame(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      listContainerRef.current?.focus();
      setActiveContext(kbContextRef.current);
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
    if (paged.tagCounts) return new Map(Object.entries(paged.tagCounts));
    const counts = new Map<string, number>();
    Object.values(publicationTagsMap).forEach(tagIds => {
      tagIds.forEach(tagId => {
        counts.set(tagId, (counts.get(tagId) || 0) + 1);
      });
    });
    return counts;
  }, [publicationTagsMap, paged.tagCounts]);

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

  // The server searches, filters and sorts: report the query when it changes.
  const debouncedSearch = useDebouncedValue(searchQuery, 250);
  const onPagedQueryChange = paged.onQueryChange;
  useEffect(() => {
    onPagedQueryChange?.({ search: debouncedSearch, filters: persistedFilters, sortBy, sortDirection });
  }, [onPagedQueryChange, debouncedSearch, persistedFilters, sortBy, sortDirection]);

  // The loaded papers, as the server sent them; the count covers every match, loaded or not.
  const filteredPublications = publications;
  const matchCount = paged.total;

  // Only the cards on screen (and a few either side) are in the DOM: a library of hundreds of
  // papers used to mount every card at once, which held the main thread for seconds. The table
  // view virtualizes its own rows, inside its own scroll area. Either view puts its
  // scrollToIndex here, for keyboard navigation to reach cards that aren't mounted.
  const scrollToIndexRef = useRef<((index: number) => void) | null>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const searchBarRef = useRef<HTMLDivElement>(null);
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
  const pagedLoadMore = paged.hasMore && !paged.loadingMore ? paged.loadMore : undefined;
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
      // Below lg the header uses display: contents and only the search row sticks.
      setStickyHeaderHeight(headerRef.current?.offsetHeight || searchBarRef.current?.offsetHeight || 0);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    if (headerRef.current) observer.observe(headerRef.current);
    if (searchBarRef.current) observer.observe(searchBarRef.current);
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
  kbContextRef.current = kbContext;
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
    onSelectAll: () => selectAllRef.current?.(),
  });

  // kbNav.selectedIds is the single source of truth for selection.
  // Both keyboard (Space) and click-based selection update kbNav directly.
  const selectedIds = kbNav.selectedIds;
  // A state setter and a useCallback: stable, so the callbacks below don't change with kbNav.
  const { setSelectedIds, clearSelection } = kbNav;

  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, [setSelectedIds]);

  // Paged: selecting all first loads every remaining page, then selects them all.
  const [selectAllWhenLoaded, setSelectAllWhenLoaded] = useState(false);
  useEffect(() => {
    if (!selectAllWhenLoaded || paged.hasMore) return;
    setSelectAllWhenLoaded(false);
    setSelectedIds(new Set(filteredPublications.map((p) => p.id)));
  }, [selectAllWhenLoaded, paged.hasMore, filteredPublications, setSelectedIds]);

  const selectAll = useCallback(() => {
    const allFilteredSelected =
      filteredPublications.length > 0 &&
      !paged.hasMore &&
      filteredPublications.every((p) => selectedIds.has(p.id));
    if (allFilteredSelected) {
      clearSelection();
    } else if (paged.hasMore) {
      setSelectAllWhenLoaded(true);
      void paged.loadAll();
    } else {
      setSelectedIds(new Set(filteredPublications.map((p) => p.id)));
    }
  }, [filteredPublications, selectedIds, clearSelection, setSelectedIds, paged]);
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
          setShowViewOptions(true);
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
          setShowViewOptions(true);
          setSortDropdownOpen((prev) => !prev);
          setFilterOpen(false);
          setPropertiesOpen(false);
          return true;
        },
      },
      {
        combo: getShortcut('publication-list', 'vaultAnalytics').combo,
        description: getShortcut('publication-list', 'vaultAnalytics').description,
        appWide: true,
        handler: (e) => {
          if (!onOpenGraph) return false;
          e.preventDefault();
          onOpenGraph();
          return true;
        },
      },
      {
        combo: getShortcut('publication-list', 'manageTags').combo,
        description: getShortcut('publication-list', 'manageTags').description,
        appWide: true,
        handler: (e) => {
          if (!(canEditTags && onUpdateTag && onDeleteTag)) return false;
          e.preventDefault();
          setIsTagManagerOpen(true);
          return true;
        },
      },
      {
        combo: getShortcut('publication-list', 'findDuplicates').combo,
        description: getShortcut('publication-list', 'findDuplicates').description,
        appWide: true,
        handler: (e) => {
          if (!onFindDuplicates) return false;
          e.preventDefault();
          onFindDuplicates();
          return true;
        },
      },
      {
        combo: 'r',
        description: 'Expand from the selected papers',
        appWide: true,
        handler: (e) => {
          if (!onDiscoverRelated || selectedPublications.length === 0) return false;
          e.preventDefault();
          onDiscoverRelated(selectedPublications);
          return true;
        },
      },
    ],
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-x-clip lg:overflow-x-hidden">
      {/* Header */}
      <header ref={headerRef} className="contents lg:block lg:bg-card/50 lg:shadow-md lg:shadow-black/5 dark:lg:shadow-black/20 lg:backdrop-blur-xl lg:border-b-2 lg:border-border lg:px-8 lg:py-4 lg:shrink-0 lg:sticky lg:top-0 lg:z-10">
        <div className="flex items-center gap-1 sm:gap-3 bg-card/95 px-3 sm:px-4 pt-2 lg:bg-transparent lg:p-0">
          {onMobileMenuOpen && (
            <MobileMenuButton
              onClick={onMobileMenuOpen}
              className="shrink-0"
            />
          )}

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              {selectedVault && (
                <div 
                  className="hidden sm:block w-4 h-4 rounded-md shrink-0 shadow-sm"
                  style={{ backgroundColor: selectedVault.color ?? undefined }}
                />
              )}
              <h1 className="text-sm min-[360px]:text-base sm:text-xl lg:text-2xl font-bold line-clamp-2 [overflow-wrap:anywhere] sm:line-clamp-none sm:truncate font-mono leading-tight">
                {selectedVault ? selectedVault.name : listTitle ? (
                  <span className="text-gradient">{listTitle}</span>
                ) : (
                  <>
                    <span className="hidden sm:inline">// </span><span className="text-gradient">all_papers</span>
                  </>
                )}
              </h1>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 sm:mt-1 font-mono sm:truncate [overflow-wrap:anywhere] leading-tight">
              {vaultOwnerName && (
                <span>by {vaultOwnerName} • </span>
              )}
              {isLoadingPublications ? '…' : matchCount} {selectedVault || listTitle ? 'item' : <><span className="hidden sm:inline">distinct </span>paper</>}{isLoadingPublications || matchCount !== 1 ? 's' : ''}
              {persistedFilters.length > 0 && (
                <span className="hidden sm:inline text-primary"> • {persistedFilters.length} filter{persistedFilters.length !== 1 ? 's' : ''}</span>
              )}
              {selectedIds.size > 0 && (
                <span className="hidden sm:inline text-neon-green"> • {selectedIds.size} selected</span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <NotificationDropdown />

            {/* Visible buttons on larger screens */}
            {onOpenGraph && (
              <ToolbarAction onClick={onOpenGraph} icon={BarChart3} label="vault_analytics" shortcut={getShortcut('publication-list', 'vaultAnalytics').combo} />
            )}

            {selectedVault && onEditVault && (
              <ToolbarAction onClick={() => onEditVault(selectedVault)} data-onboarding-target="vault-settings" icon={Settings} label="vault_settings" shortcut={getShortcut('global', 'vaultSettings').combo} />
            )}

            {/* Tag Manager - only shown when canEditTags and handlers are provided */}
            {canEditTags && onUpdateTag && onDeleteTag && (
              <Sheet open={isTagManagerOpen} onOpenChange={setIsTagManagerOpen}>
                <SheetTrigger asChild>
                  <ToolbarAction icon={Tags} label="manage_tags" shortcut={getShortcut('publication-list', 'manageTags').combo} />
                </SheetTrigger>
                <SheetContent className="w-full sm:w-[540px]">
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
            {(onOpenGraph || (selectedVault && onEditVault) || (canEditTags && onUpdateTag && onDeleteTag) || onFindDuplicates || onExpandVault) && (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" className="size-10 sm:size-9 lg:hidden" title="more actions">
                    <MoreVertical className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="font-mono max-sm:[&_[role=menuitem]]:min-h-10">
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
                  {onExpandVault && (
                    <DropdownMenuItem onClick={onExpandVault}>
                      <Network className="w-4 h-4 mr-2" />
                      expand_vault
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {onFindDuplicates && (
              <ToolbarAction onClick={onFindDuplicates} icon={CopyCheck} label="find_duplicates" shortcut={getShortcut('publication-list', 'findDuplicates').combo} />
            )}

            {onExpandVault && (
              <ToolbarAction onClick={onExpandVault} icon={Network} label="expand_vault" />
            )}

            {onAddPublication && (
              <Button onClick={onAddPublication} variant="glow" data-onboarding-target="add-paper" aria-label="add_paper" className="size-10 p-0 sm:h-9 sm:w-auto sm:px-3 font-mono">
                <Plus className="w-4 h-4 sm:mr-2" />
                <span className="hidden sm:inline">add_paper</span>
              </Button>
            )}
          </div>
        </div>

        {/* Search, filters and view settings */}
        <div ref={searchBarRef} className="mobile-search-bar px-3 sm:px-4 lg:px-0 lg:mt-5 flex flex-wrap gap-1.5 sm:gap-3 items-center">
          {/* Search input — left side, grows to fill available space */}
          <div className="relative flex-1 min-w-0 sm:min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              ref={searchInputRef}
              type="text"
              aria-label="search papers"
              placeholder="search_papers..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={cn("pl-9 h-10 sm:h-9 font-mono placeholder:text-xs sm:placeholder:text-sm", !searchQuery && "md:pr-16")}
            />
            <SearchKbdHint hidden={!!searchQuery} />
          </div>

          {/* Filter button with shortcut hint */}
          <div className="flex items-center">
            <KbdHint shortcut="f" size="xs" className="hidden md:inline-flex mr-1" />
            <div className={cn(
              "relative overflow-visible",
              persistedFilters.length > 0 && 'bg-primary/10 border-primary rounded-xl'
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

          <Button
            variant={showViewOptions ? 'default' : 'outline'}
            className="gap-1 px-2 font-mono text-xs sm:hidden"
            aria-expanded={showViewOptions}
            aria-controls={viewOptionsId}
            onClick={() => setShowViewOptions((open) => !open)}
          >
            <SlidersHorizontal /> view
          </Button>

          <div
            id={viewOptionsId}
            className={cn("flex-1 basis-[calc(100%-3rem)] flex-wrap items-center justify-between gap-1.5 sm:contents", showViewOptions ? "flex" : "hidden")}
          >
            {/* Sort button with shortcut hint */}
            <div className="flex items-center">
              <KbdHint shortcut="s" size="xs" className="hidden md:inline-flex mr-1" />
              <div className="relative overflow-visible">
                <DropdownMenu modal={false} open={sortDropdownOpen} onOpenChange={setSortDropdownOpen}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      className={cn(
                        "h-10 w-auto px-2 gap-1 font-mono text-xs sm:size-9 sm:px-0 relative overflow-visible",
                        sortBy !== 'created' && 'bg-primary/10 border-primary'
                      )}
                      title={`sorting by: ${sortBy.replace('_', ' ')}`}
                    >
                      <SortAsc className="w-4 h-4" />
                      <span className="sm:hidden">sort</span>
                      {sortBy !== 'created' && (
                        <span className="absolute -top-1 -right-1 w-2 h-2 bg-primary rounded-full z-10"></span>
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="font-mono max-sm:[&_[role=menuitem]]:min-h-10" onCloseAutoFocus={handleToolbarCloseAutoFocus}>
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
                            <ArrowUpDown className="w-3 h-3 text-muted-foreground" />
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
          </div>

          <div className={cn(
            "w-full flex-wrap items-center gap-1.5 sm:contents",
            selectedIds.size > 0 ? "flex" : showViewOptions ? "contents" : "hidden"
          )}>
            {selectedIds.size > 0 && (
              <Button variant="ghost" className="mr-auto px-1 text-xs font-mono sm:hidden" onClick={clearSelection} aria-label={`clear ${selectedIds.size} selected`}>
                <X /> {selectedIds.size} selected
              </Button>
            )}
            {/* Select all: always there (invisible with no papers), so the toolbar doesn't move when papers arrive. */}
              <div className={cn('flex items-center', filteredPublications.length === 0 && 'invisible')} aria-hidden={filteredPublications.length === 0 || undefined}>
                <KbdHint
                  shortcut={selectedIds.size > 0 ? 'Ctrl+D' : 'Ctrl+A'}
                  size="xs"
                  className="hidden md:inline-flex mr-1"
                />
                <Button
                  variant="outline"
                  size="icon"
                  className="size-10 sm:size-9"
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

            {selectedIds.size > 0 && onDiscoverRelated && (
              <div className="flex items-center">
                <KbdHint shortcut="r" size="xs" className="hidden md:inline-flex mr-1" />
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="expand_from_selected"
                  onClick={() => onDiscoverRelated(selectedPublications)}
                  className="size-10 sm:h-9 sm:w-auto sm:px-3 font-mono"
                >
                  <Telescope className="w-4 h-4 sm:mr-2" />
                  <span className="hidden sm:inline">expand_from_selected</span>
                </Button>
              </div>
            )}

            {selectedIds.size > 0 && (
              <div className="flex items-center">
                <KbdHint shortcut="Ctrl+E" size="xs" className="hidden md:inline-flex mr-1" />
                <Button
                  variant="accent"
                  size="icon"
                  aria-label={`export(${selectedIds.size})`}
                  onClick={() => onExportBibtex(selectedPublications)}
                  className="h-10 w-auto px-2 sm:size-9 sm:px-0 lg:w-auto lg:px-3 font-mono"
                >
                  <Download className="w-4 h-4 lg:mr-2" />
                  <span className="sm:hidden lg:inline font-mono">export({selectedIds.size})</span>
                </Button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Keyboard navigation hint bar: always there, invisible without papers, so the list below
          never moves when papers arrive. */}
      <KbdFooterHint className={cn('shrink-0 hidden md:flex', filteredPublications.length === 0 && 'invisible')} />

      {/* Publication list */}
      <div
        ref={listContainerRef}
        className="flex-1 overflow-y-auto scrollbar-thin overflow-x-hidden p-3 sm:p-4 lg:p-8 lg:pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] outline-none"
        data-onboarding-target="publication-content"
        role="region"
        aria-label="papers"
      >
        {filteredPublications.length === 0 ? (
          isLoadingPublications ? (
            <PublicationListSkeleton mode={viewMode === 'table' ? 'table' : 'cards'} message={loadingMessage} />
          ) : (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <ProgressiveImage
                src={searchQuery || filters.length > 0 ? '/assets/bibbi/thinking.webp' : '/assets/bibbi/curious.webp'}
                sizes="144px"
                alt=""
                className="mb-6 size-36 rounded-[36%]"
              />
              <h3 className="mb-2 break-all font-mono text-xl font-bold sm:text-2xl">
                {searchQuery || filters.length > 0 ? '// no_results_found' : '// no_papers_yet'}
              </h3>
              <p className="mb-8 max-w-sm text-sm text-muted-foreground">
                {searchQuery || filters.length > 0
                  ? 'try a different search or adjust your filters.'
                  : onAddPublication
                    ? 'add your first paper to start building your library.'
                    : 'no papers to display.'}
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
          <>
          {/* the card titles are h3s under the page's h1: a heading between them keeps the order */}
          <h2 className="sr-only">papers</h2>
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
          </>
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
  kbItemProps: (index: number) => Record<string, unknown>;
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
      {...kbItemProps(index)}
      role="group"
      aria-label={pub.title}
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
