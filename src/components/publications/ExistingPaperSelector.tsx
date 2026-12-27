import { useState, useEffect, useMemo } from 'react';
import { Publication, Vault } from '@/types/database';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Search, Check } from 'lucide-react';
import { LoadingSpinner } from '@/components/ui/loading';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { usePagedLibrary } from '@/hooks/usePagedLibrary';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { showError } from '@/lib/toast';
import { usePreAddRelationshipScan, commitStagedRelations } from '@/hooks/usePreAddRelationshipScan';
import { PreAddRelationshipScanPanel } from './PreAddRelationshipScanPanel';

interface ExistingPaperSelectorProps {
  vaults: Vault[];
  currentVaultId: string | null;
  onAddToVaults: (publicationId: string, vaultIds: string[]) => Promise<void>;
  /** Called once the user is done reviewing (or there was nothing to review) — the host dialog should close. */
  onDone: () => void;
  /** The host dialog's open state — used to reset the review screen when the
   * dialog closes via any path (X, Escape, outside click), not just "done".
   * The host keeps this component mounted across opens (forceMount), so
   * without this a stale review screen from a prior add would otherwise
   * reappear on the next open. */
  open: boolean;
}

export function ExistingPaperSelector({
  vaults,
  currentVaultId,
  onAddToVaults,
  onDone,
  open,
}: ExistingPaperSelectorProps) {
  const { user } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPublication, setSelectedPublication] = useState<Publication | null>(null);
  const [selectedVaultIds, setSelectedVaultIds] = useState<Set<string>>(new Set());
  const [isAdding, setIsAdding] = useState(false);

  // Your papers a page at a time while the dialog is open (#295): the search runs on the server,
  // over the whole library, and each page says which vaults its papers are in.
  const library = usePagedLibrary(open && user ? user.id : null);
  const debouncedSearch = useDebouncedValue(searchQuery, 250);
  const onLibraryQueryChange = library.source.onQueryChange;
  useEffect(() => {
    onLibraryQueryChange({ search: debouncedSearch, filters: [], sortBy: 'created', sortDirection: 'desc' });
  }, [debouncedSearch, onLibraryQueryChange]);

  // Pre-add relationship scan (Library tab), against every vault the paper is about to be added
  // to (#222): see usePreAddRelationshipScan.
  const selectedVaultIdList = useMemo(() => Array.from(selectedVaultIds), [selectedVaultIds]);
  const relationScan = usePreAddRelationshipScan(selectedPublication, selectedVaultIdList, open);

  const handleSelectPublication = (pub: Publication) => {
    setSelectedPublication(pub);
    setSearchQuery('');
    // Pre-select current vault if available
    if (currentVaultId) {
      setSelectedVaultIds(new Set([currentVaultId]));
    }
  };

  const toggleVault = (vaultId: string) => {
    const newSet = new Set(selectedVaultIds);
    if (newSet.has(vaultId)) {
      newSet.delete(vaultId);
    } else {
      newSet.add(vaultId);
    }
    setSelectedVaultIds(newSet);
  };

  const handleScanRelationships = async () => {
    try {
      await relationScan.scan();
    } catch (error) {
      showError('Could not check relationships', error instanceof Error ? error.message : 'Unknown error');
    }
  };

  const handleAdd = async () => {
    if (!selectedPublication || selectedVaultIds.size === 0) return;

    const addedPublication = selectedPublication;
    const vaultIds = Array.from(selectedVaultIds);
    const pendingScans = relationScan.scans;

    setIsAdding(true);
    try {
      await onAddToVaults(addedPublication.id, vaultIds);
      setSelectedPublication(null);
      setSelectedVaultIds(new Set());

      // Write the relations approved during the scan, per vault, now that each has its copy.
      if (relationScan.stagedCount > 0 && user) {
        const failed = await commitStagedRelations(addedPublication.id, pendingScans, user.id);
        if (failed.length > 0) {
          const names = failed.map((f) => vaults.find((v) => v.id === f.vaultId)?.name ?? f.vaultId);
          showError(
            'Paper added, but could not save its relationships',
            failed.length === 1 && vaultIds.length === 1 ? failed[0].message : `In ${names.join(', ')}: ${failed[0].message}`,
          );
        }
      }

      relationScan.reset();
      onDone();
    } finally {
      setIsAdding(false);
    }
  };

  const formatAuthors = (authors: string[]) => {
    if (!authors || authors.length === 0) return 'Unknown author';
    if (authors.length === 1) return authors[0];
    if (authors.length === 2) return authors.join(' & ');
    return `${authors[0]} et al.`;
  };

  return (
    <div className="space-y-4 flex flex-col min-h-[320px] sm:min-h-0 h-full">
      {!selectedPublication ? (
        <>
          <div className="space-y-2 shrink-0">
            <Label className="font-semibold">search your papers</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="search by title or author..."
                className="pl-10 font-mono text-sm"
              />
            </div>
            <p className="text-xs text-muted-foreground font-mono">
              // find papers from your library or shared vaults
            </p>
          </div>

          {/* Search Results */}
          <div className="border-2 rounded-lg flex-1 min-h-0">
            <ScrollArea className="h-full max-h-full min-h-0">
              <div className="p-2 space-y-1">
                {library.papers.length > 0 ? (
                  library.papers.map((pub) => (
                    <button
                      key={pub.id}
                      className={cn(
                        "w-full text-left p-3 rounded-lg border transition-colors",
                        "hover:bg-primary/10 hover:border-primary/30",
                        "focus:outline-none focus:ring-2 focus:ring-primary/50"
                      )}
                      onClick={() => handleSelectPublication(pub)}
                    >
                      <p className="font-medium text-sm line-clamp-2">{pub.title}</p>
                      <p className="text-xs text-muted-foreground font-mono mt-1">
                        {formatAuthors(pub.authors || [])} • {pub.year || 'n.d.'}
                      </p>
                    </button>
                  ))
                ) : !library.loaded || library.loading ? (
                  <div className="flex justify-center py-8"><LoadingSpinner size="sm" fixedWidth /></div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground font-mono text-sm">
                    {searchQuery.trim() 
                      ? `// no papers found matching "${searchQuery}"`
                      : '// no papers in your library yet'
                    }
                  </div>
                )}
                {library.papers.length > 0 && library.source.hasMore && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full font-mono text-xs"
                    disabled={library.source.loadingMore}
                    onClick={library.source.loadMore}
                  >
                    {library.source.loadingMore
                      ? <LoadingSpinner size="xs" />
                      : `// showing ${library.papers.length} of ${library.total}: load_more`}
                  </Button>
                )}
              </div>
            </ScrollArea>
          </div>
        </>
      ) : (
        <>
          {/* Selected Paper */}
          <div className="space-y-2">
            <Label className="font-semibold">selected paper</Label>
            <div className="p-4 border-2 rounded-lg bg-primary/5 border-primary/30">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm line-clamp-2">{selectedPublication.title}</p>
                  <p className="text-xs text-muted-foreground font-mono mt-1">
                    {formatAuthors(selectedPublication.authors ?? [])} • {selectedPublication.year || 'n.d.'}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedPublication(null);
                    setSelectedVaultIds(new Set());
                  }}
                  className="shrink-0 text-xs font-mono"
                >
                  change
                </Button>
              </div>
            </div>
          </div>

          {/* Vault Selection */}
          <div className="space-y-2">
            <Label className="font-semibold font-mono">add_to_vaults</Label>
            <p className="text-xs text-muted-foreground font-mono mb-2">
              // select one or more vaults to add this paper
            </p>
            <div className="border-2 rounded-lg max-h-48">
              <ScrollArea className="max-h-48 min-h-[120px] sm:min-h-0 sm:max-h-48 overflow-y-auto">
                <div className="p-2 space-y-1">
                  {vaults.map((vault) => {
                    const isSelected = selectedVaultIds.has(vault.id);
                    const isCurrentVault = (library.vaultsMap[selectedPublication.id] ?? []).includes(vault.id);
                    
                    return (
                      <button
                        key={vault.id}
                        className={cn(
                          "w-full flex items-center gap-3 p-3 rounded-lg border transition-colors text-left",
                          isSelected
                            ? "bg-primary/10 border-primary/50"
                            : "hover:bg-muted/50 border-transparent",
                          isCurrentVault && "opacity-50 cursor-not-allowed"
                        )}
                        onClick={() => !isCurrentVault && toggleVault(vault.id)}
                        disabled={isCurrentVault}
                      >
                        <div className={cn(
                          "w-5 h-5 rounded border-2 flex items-center justify-center shrink-0",
                          isSelected ? "bg-primary border-primary" : "border-muted-foreground"
                        )}>
                          {isSelected && <Check className="w-3 h-3 text-primary-foreground" />}
                        </div>
                        <div
                          className="w-4 h-4 rounded-md shrink-0"
                          style={{ backgroundColor: vault.color ?? undefined }}
                        />
                        <span className="flex-1 text-sm font-medium truncate">
                          {vault.name}
                        </span>
                        {isCurrentVault && (
                          <span className="text-xs text-muted-foreground font-mono">
                            (current)
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </ScrollArea>
            </div>
          </div>

          {/* Pre-add relationship scan: a paper with a DOI, against each selected vault (#222). */}
          {selectedPublication.doi?.trim() && selectedVaultIds.size > 0 && (
            <PreAddRelationshipScanPanel
              vaults={vaults.filter((v) => selectedVaultIds.has(v.id))}
              scans={relationScan.scans}
              scanning={relationScan.scanning}
              stagedCount={relationScan.stagedCount}
              onScan={() => void handleScanRelationships()}
              onApprove={relationScan.approve}
              onDismiss={relationScan.dismiss}
            />
          )}

          {/* Add Button */}
          <div className="flex justify-end pt-2">
            <Button
              variant="glow"
              onClick={handleAdd}
              disabled={isAdding || selectedVaultIds.size === 0}
            >
              {isAdding ? (
                <>
                  <LoadingSpinner size="xs" className="mr-2" />
                  adding...
                </>
              ) : (
                `add_to_${selectedVaultIds.size}_vault${selectedVaultIds.size !== 1 ? 's' : ''}`
              )}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
