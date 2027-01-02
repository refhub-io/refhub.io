import { type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useColumnWidths } from '@/hooks/useColumnWidths';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { LayoutGrid, List, Settings2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useViewSettingsPersistence } from '@/hooks/useViewSettingsPersistence';

export type ViewMode = 'cards' | 'table';

export interface VisibleColumns {
  title: boolean;
  authors: boolean;
  year: boolean;
  journal: boolean;
  tags: boolean;
  vault: boolean;
  doi: boolean;
  notes: boolean;
  type: boolean;
  relations: boolean;
  pdf: boolean;
  abstract: boolean;
  reading_state: boolean;
  important: boolean;
}

interface ViewSettingsProps {
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  visibleColumns?: VisibleColumns;
  onVisibleColumnsChange?: (columns: VisibleColumns) => void;
  isViewModeChanged?: boolean;
  isVisibleColumnsChanged?: boolean;
  viewHint?: ReactNode;
  propertiesHint?: ReactNode;
  propertiesOpen?: boolean;
  onPropertiesOpenChange?: (open: boolean) => void;
  onPropertiesCloseAutoFocus?: (event: Event) => void;
  /** Show the cards/table toggle (default). Off where only cards exist, e.g. curated sections. */
  showViewMode?: boolean;
}

const COLUMN_OPTIONS: { key: keyof VisibleColumns; label: string }[] = [
  { key: 'title', label: 'title' },
  { key: 'authors', label: 'authors' },
  { key: 'year', label: 'year' },
  { key: 'journal', label: 'journal' },
  { key: 'tags', label: 'tags' },
  { key: 'vault', label: 'vault' },
  { key: 'type', label: 'type' },
  { key: 'reading_state', label: 'reading state' },
  { key: 'important', label: 'important' },
  { key: 'doi', label: 'doi' },
  { key: 'notes', label: 'notes' },
  { key: 'relations', label: 'relations' },
  { key: 'pdf', label: 'pdf' },
  { key: 'abstract', label: 'abstract' },
];

// eslint-disable-next-line react-refresh/only-export-components
export const DEFAULT_VISIBLE_COLUMNS: VisibleColumns = {
  title: true,
  authors: true,
  year: true,
  journal: true,
  tags: true,
  vault: false,
  doi: false,
  notes: true,
  type: false,
  relations: true,
  pdf: true,
  abstract: false,
  reading_state: true,
  important: true,
};

export function ViewSettings({
  viewMode: externalViewMode,
  onViewModeChange: externalOnViewModeChange,
  visibleColumns: externalVisibleColumns,
  onVisibleColumnsChange: externalOnVisibleColumnsChange,
  isViewModeChanged = false,
  isVisibleColumnsChanged = false,
  viewHint,
  propertiesHint,
  propertiesOpen,
  onPropertiesOpenChange,
  onPropertiesCloseAutoFocus,
  showViewMode = true,
}: ViewSettingsProps) {
  const {
    viewMode: persistedViewMode,
    visibleColumns: persistedVisibleColumns,
    updateViewMode,
    updateVisibleColumns
  } = useViewSettingsPersistence();

  // Use external props if provided, otherwise use persisted values
  const currentViewMode = externalViewMode ?? persistedViewMode;
  const { widths: columnWidths, resetAll: resetColumnWidths } = useColumnWidths();
  const currentVisibleColumns = externalVisibleColumns ?? persistedVisibleColumns;

  const handleViewModeChange = (mode: ViewMode) => {
    if (externalOnViewModeChange) {
      externalOnViewModeChange(mode);
    } else {
      updateViewMode(mode);
    }
  };

  const toggleColumn = (key: keyof VisibleColumns) => {
    // Don't allow disabling title
    if (key === 'title') return;

    const newColumns = {
      ...currentVisibleColumns,
      [key]: !currentVisibleColumns[key],
    };

    if (externalOnVisibleColumnsChange) {
      externalOnVisibleColumnsChange(newColumns);
    } else {
      updateVisibleColumns(newColumns);
    }
  };

  const activeColumnCount = Object.values(currentVisibleColumns).filter(Boolean).length;

  return (
    <div className="flex items-center gap-2">
      {/* View Mode Toggle, its shortcut hint 4px before it like the toolbar's other hints */}
      {showViewMode && <div className="flex items-center gap-1">
      {viewHint}
      <div className={cn(
        "flex items-center border border-input rounded-lg overflow-visible relative",
        (isViewModeChanged || isVisibleColumnsChanged) && 'bg-primary/10 border-primary'
      )}>
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            'size-10 sm:size-9 rounded-none rounded-l-[calc(var(--radius)-1px)] border-0',
            currentViewMode === 'cards' && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground'
          )}
          onClick={() => handleViewModeChange('cards')}
          aria-pressed={currentViewMode === 'cards'}
          title="card view"
        >
          <LayoutGrid className="w-4 h-4" />
        </Button>
        {/* v shortcut hint now outside in PublicationList */}
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            'size-10 sm:size-9 rounded-none rounded-r-[calc(var(--radius)-1px)] border-0',
            currentViewMode === 'table' && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground'
          )}
          onClick={() => handleViewModeChange('table')}
          aria-pressed={currentViewMode === 'table'}
          title="table view"
        >
          <List className="w-4 h-4" />
        </Button>
        {currentViewMode === 'table' && ( // Show indicator when current mode is table (not default)
          <span className="absolute -top-1 -right-1 w-2 h-2 bg-primary rounded-full z-10"></span>
        )}
      </div>
      </div>}

      {/* Column Settings, with its hint the same way */}
      <div className="flex items-center gap-1">
      {propertiesHint}
      <Popover open={propertiesOpen} onOpenChange={onPropertiesOpenChange}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className={cn(
              "h-10 sm:h-9 px-2 sm:px-3 gap-1 sm:gap-2 font-mono text-xs relative",
              isVisibleColumnsChanged && 'bg-primary/10 border-primary'
            )}
            data-properties-trigger
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span className="sm:hidden">fields</span>
            <span className="hidden sm:inline">fields</span>
            <span className={cn(
              "hidden sm:inline bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-[10px]",
              isVisibleColumnsChanged && "bg-primary text-primary-foreground font-bold"
            )}>
              {activeColumnCount}
            </span>
            {isVisibleColumnsChanged && (
              <span className="absolute -top-1 -right-1 w-2 h-2 bg-primary rounded-full z-10"></span>
            )}
            {/* p shortcut hint now outside in PublicationList */}
          </Button>
        </PopoverTrigger>
        {/* kept on screen: inside the viewport, as tall as the room it has, scrolling past that (it used to
            open upwards off a phone's screen) */}
        <PopoverContent align="end" collisionPadding={8} className="w-56 p-3 bg-popover border-2 max-h-[var(--radix-popover-content-available-height)] overflow-y-auto" onCloseAutoFocus={onPropertiesCloseAutoFocus}>
          <div className="space-y-3">
            <h4 className="text-sm font-semibold">visible fields</h4>
            <p className="text-xs text-muted-foreground font-mono">
              // toggle columns in {currentViewMode} view
            </p>
            <div className="space-y-2">
              {COLUMN_OPTIONS.map((col) => (
                <div key={col.key} className="flex items-center gap-2">
                  <Checkbox
                    id={col.key}
                    checked={currentVisibleColumns[col.key]}
                    onCheckedChange={() => toggleColumn(col.key)}
                    disabled={col.key === 'title'}
                    className="data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                  />
                  <Label
                    htmlFor={col.key}
                    className={cn(
                      'text-xs font-mono cursor-pointer',
                      col.key === 'title' && 'text-muted-foreground'
                    )}
                  >
                    {col.label}
                    {col.key === 'title' && ' (required)'}
                  </Label>
                </div>
              ))}
            </div>
            {currentViewMode === 'table' && (
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-xs text-muted-foreground font-mono">// drag a header's edge to resize a column</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 w-full px-2 font-mono text-xs"
                  disabled={Object.keys(columnWidths).length === 0}
                  onClick={resetColumnWidths}
                >
                  reset
                </Button>
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>
      </div>
    </div>
  );
}
