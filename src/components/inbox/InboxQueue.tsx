import { useEffect, useRef, useState } from 'react';
import { useHotkeys } from '@/hooks/useKeyboardNavigation';
import { useKeyboardContext } from '@/contexts/KeyboardContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useFocusSearchShortcut } from '@/hooks/useFocusSearchShortcut';
import { KbdHint, SearchKbdHint } from '@/components/ui/KbdHint';
import { TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TooltipProvider } from '@/components/ui/tooltip';
import { InboxItemCard } from './InboxItemCard';
import { InboxItemRow } from './InboxItemRow';
import { LayoutGrid, List as ListIcon, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getShortcut } from '@/config/kbd.config';
import type { InboxItem, Vault, Tag } from '@/types/database';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';

export interface InboxQueueProps {
  items: InboxItem[];
  duplicateTitles: Record<string, string>; // itemId -> existing publication title
  /** While the inbox loads, it isn't empty yet: no empty state. */
  loading?: boolean;
  vaults: Vault[];
  tags: Tag[];
  onAccept: (id: string, vaultId: string, tagIds: string[]) => void;
  onReject: (id: string) => void;
  onMerge: (id: string) => void;
  onPostpone: (id: string) => void;
  /** Looks an item's DOI up and saves its abstract; resolves to it, or null without one. */
  onFetchAbstract: (id: string) => Promise<string | null>;
}

type ViewMode = 'cards' | 'list';
const VIEW_MODE_STORAGE_KEY = 'inbox-view-mode';

function readPersistedViewMode(): ViewMode {
  try {
    const stored = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    return stored === 'list' ? 'list' : 'cards';
  } catch {
    return 'cards';
  }
}

export function InboxQueue({ items: pendingItems, duplicateTitles, vaults, tags, onAccept, onReject, onMerge, onPostpone, onFetchAbstract, loading = false }: InboxQueueProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  useFocusSearchShortcut(searchInputRef);
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  // Render and run shortcuts on the same results. Keep filing choices for hidden papers.
  const items = query ? pendingItems.filter(({ parsed_fields, source_ref }) => {
    const { title, authors, doi, year } = parsed_fields;
    return [title, ...(authors ?? []), doi, year, source_ref].some(value => value?.toString().toLowerCase().includes(query));
  }) : pendingItems;

  const [focusedIndex, setFocusedIndex] = useState(0);
  const [selections, setSelections] = useState<Record<string, { vaultId: string | null; tagIds: string[] }>>({});
  const [viewMode, setViewMode] = useState<ViewMode>(readPersistedViewMode);
  // Items whose abstract is shown whole (#551): the e shortcut or the item's own button.
  const [openAbstracts, setOpenAbstracts] = useState<Set<string>>(new Set());
  const toggleAbstract = (id: string) => setOpenAbstracts((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  // Stable callbacks, so the inbox's keyboard context is pushed once and popped on unmount.
  const { pushContext, popContext } = useKeyboardContext();
  useEffect(() => {
    pushContext('inbox');
    return () => popContext();
  }, [pushContext, popContext]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {
      // Per-viewer convenience only -- fine to silently drop in private browsing etc.
    }
  }, [viewMode]);

  // Seeds a card's vault/tag selection from the computed suggestion the first
  // time it becomes available, without clobbering a selection the user has
  // already touched (selections[item.id] already existing means either).
  useEffect(() => {
    pendingItems.forEach((item) => {
      if (item.suggested_vault_id === null && (!item.suggested_tag_ids || item.suggested_tag_ids.length === 0)) return;
      setSelections((prev) => {
        if (prev[item.id]) return prev;
        return {
          ...prev,
          [item.id]: { vaultId: item.suggested_vault_id, tagIds: item.suggested_tag_ids ?? [] },
        };
      });
    });
  }, [pendingItems]);

  // Clamp to [0, items.length - 1] on both ends -- 'j' at the end of an
  // already-empty (or about-to-empty) queue can drive focusedIndex to -1
  // (Math.min(i + 1, items.length - 1) with items.length === 0), and without
  // the lower clamp too, items[-1] stays undefined even after items reappear
  // until an unrelated 'k' press happens to correct it back to 0.
  const clampedIndex = Math.max(0, Math.min(focusedIndex, Math.max(items.length - 1, 0)));
  const focusedItem = items[clampedIndex];

  const getSelection = (id: string) => selections[id] ?? { vaultId: null, tagIds: [] };

  // Combos/descriptions read from kbdConfig.inbox (the single source of
  // truth the help overlay and <KbdHint>s also read from) rather than being
  // repeated here as literals, which could silently drift from what's
  // actually documented.
  useHotkeys('inbox', [
    { ...getShortcut('inbox', 'toggleView'), handler: () => setViewMode((prev) => (prev === 'cards' ? 'list' : 'cards')) },
    { ...getShortcut('inbox', 'moveDown'), handler: () => setFocusedIndex((i) => Math.min(i + 1, items.length - 1)) },
    // ArrowDown/ArrowUp registered separately from kbd.config's 'j'/'k' combo
    // strings -- parseCombo() doesn't understand the " / " alternative syntax
    // used for display elsewhere (e.g. 'j / ↓'), so each physical key needs
    // its own hotkey entry to actually fire.
    { combo: 'ArrowDown', description: getShortcut('inbox', 'moveDown').description, handler: () => setFocusedIndex((i) => Math.min(i + 1, items.length - 1)) },
    { ...getShortcut('inbox', 'moveUp'), handler: () => setFocusedIndex((i) => Math.max(i - 1, 0)) },
    { combo: 'ArrowUp', description: getShortcut('inbox', 'moveUp').description, handler: () => setFocusedIndex((i) => Math.max(i - 1, 0)) },
    { ...getShortcut('inbox', 'accept'), handler: () => {
      if (!focusedItem) return;
      const sel = getSelection(focusedItem.id);
      if (sel.vaultId) onAccept(focusedItem.id, sel.vaultId, sel.tagIds);
    } },
    { ...getShortcut('inbox', 'reject'), handler: () => { if (focusedItem) onReject(focusedItem.id); } },
    { ...getShortcut('inbox', 'merge'), handler: () => {
      if (focusedItem && duplicateTitles[focusedItem.id]) onMerge(focusedItem.id);
    } },
    { ...getShortcut('inbox', 'postpone'), handler: () => { if (focusedItem) onPostpone(focusedItem.id); } },
    { ...getShortcut('inbox', 'toggleAbstract'), handler: () => { if (focusedItem) toggleAbstract(focusedItem.id); } },
  ]);

  const itemProps = (item: InboxItem, index: number) => {
    const sel = getSelection(item.id);
    return {
      item,
      duplicatePublicationTitle: duplicateTitles[item.id] ?? null,
      vaults,
      tags,
      selectedVaultId: sel.vaultId,
      selectedTagIds: sel.tagIds,
      onVaultChange: (vaultId: string | null) => setSelections((prev) => ({ ...prev, [item.id]: { ...getSelection(item.id), vaultId } })),
      onTagsChange: (tagIds: string[]) => setSelections((prev) => ({ ...prev, [item.id]: { ...getSelection(item.id), tagIds } })),
      onAccept: () => { if (sel.vaultId) onAccept(item.id, sel.vaultId, sel.tagIds); },
      onReject: () => onReject(item.id),
      onMerge: () => onMerge(item.id),
      onPostpone: () => onPostpone(item.id),
      focused: index === clampedIndex,
      abstractOpen: openAbstracts.has(item.id),
      onToggleAbstract: () => toggleAbstract(item.id),
      onFetchAbstract: () => onFetchAbstract(item.id),
    };
  };

  return (
    <div className="space-y-3">
      <div className="mobile-search-bar -mx-4 flex items-center gap-2 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchInputRef}
            type="search"
            aria-label="search inbox"
            placeholder="search_inbox..."
            className={cn('pl-10 font-mono placeholder:text-xs sm:placeholder:text-sm', !search && 'md:pr-16')}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setFocusedIndex(0);
            }}
          />
          <SearchKbdHint hidden={!!search} />
        </div>
        <p className="hidden sm:flex items-center gap-2 text-xs font-mono text-muted-foreground">
          {items.length} pending
          {/* always there, invisible with fewer than two items, so the search box beside it
              doesn't narrow when the items arrive */}
          <span aria-hidden={items.length < 2 || undefined} className={cn('hidden sm:inline-flex items-center gap-1 text-muted-foreground', items.length < 2 && 'invisible')}>
            navigate <KbdHint shortcut={['j', 'k']} size="xs" />
          </span>
        </p>
        <div className="flex items-center gap-1.5">
          <KbdHint shortcut="v" className="hidden sm:inline-flex" />
          <div className="flex items-center rounded-md border border-input overflow-hidden">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Card view"
              aria-pressed={viewMode === 'cards'}
              onClick={() => setViewMode('cards')}
              className={cn('size-10 sm:size-8 rounded-none focus-visible:ring-inset focus-visible:ring-offset-0', viewMode === 'cards' && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground')}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={cn('size-10 sm:size-8 rounded-none focus-visible:ring-inset focus-visible:ring-offset-0', viewMode === 'list' && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground')}
            >
              <ListIcon className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {query && items.length === 0 ? (
        <div role="status" className="py-6 text-center font-mono text-sm text-muted-foreground">
          <BibbiReaction mood="searching" size="md" className="mb-3" />
          <p>// no matching papers</p>
        </div>
      ) : !query && !loading && pendingItems.length === 0 ? (
        <div role="status" className="py-10 text-center">
          <BibbiReaction mood="delighted" size="lg" className="mb-4" />
          <p className="font-mono text-sm text-muted-foreground">// all_filed</p>
          <p className="mt-1 text-sm text-muted-foreground">nothing waiting. save a paper above, or from the browser extension, and file it when you&apos;re ready.</p>
        </div>
      ) : viewMode === 'list' ? (
        <TooltipProvider delayDuration={200}>
          <div className="w-full border border-border rounded-lg overflow-auto scrollbar-thin">
            <table className="w-full min-w-max caption-bottom text-sm">
              <TableHeader className="[&_tr]:border-b sticky top-0 z-10 bg-background/95 backdrop-blur-sm">
                <TableRow className="bg-muted/30 hover:bg-muted/30">
                  <TableHead className="font-mono text-xs">title</TableHead>
                  <TableHead className="font-mono text-xs">source</TableHead>
                  <TableHead className="font-mono text-xs">status</TableHead>
                  <TableHead className="font-mono text-xs">vault</TableHead>
                  <TableHead className="font-mono text-xs">tags</TableHead>
                  <TableHead className="font-mono text-xs w-40 text-right">actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item, index) => (
                  <InboxItemRow key={item.id} {...itemProps(item, index)} />
                ))}
              </TableBody>
            </table>
          </div>
        </TooltipProvider>
      ) : (
        <div className="space-y-3">
          {/* the card titles are h3s under the page's h1: a heading between them keeps the order */}
          <h2 className="sr-only">papers to review</h2>
          {items.map((item, index) => (
            <InboxItemCard key={item.id} {...itemProps(item, index)} />
          ))}
        </div>
      )}
    </div>
  );
}
