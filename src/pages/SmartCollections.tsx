import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { SidebarDndBoundary } from '@/components/layout/SidebarDndBoundary';
import { MobileMenuButton } from '@/components/layout/MobileMenuButton';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { LoadingSpinner } from '@/components/ui/loading';
import { Plus, Pencil, Trash2, Search, Sparkles, Filter, FileText } from 'lucide-react';
import { useFocusSearchShortcut } from '@/hooks/useFocusSearchShortcut';
import { SearchKbdHint } from '@/components/ui/KbdHint';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useVaults } from '@/hooks/useVaults';
import { useAllPublications } from '@/hooks/useAllPublications';
import { useSmartCollections } from '@/hooks/useSmartCollections';
import { useVaultLifecycle } from '@/hooks/useVaultLifecycle';
import { SmartCollectionDialog } from '@/components/collections/SmartCollectionDialog';
import { ProfileDialog } from '@/components/profile/ProfileDialog';
import { VaultDialog } from '@/components/vaults/VaultDialog';
import { applyFilters } from '@/components/publications/FilterBuilder';
import type { SmartCollection, Tag, Vault } from '@/types/database';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/** Each rule of a collection as a short phrase, e.g. "tags contains survey". */
function describeRules(collection: SmartCollection, tags: Tag[], vaults: Vault[]): string[] {
  return collection.filters
    .map((f) => {
      // Never fall back to the raw id: while tags/vaults are still loading
      // (or if the referenced one was since deleted) this used to flash the
      // UUID itself instead of a name.
      let displayValue = f.value;
      if (f.field === 'tags') displayValue = tags.find((t) => t.id === f.value)?.name ?? 'unknown_tag';
      if (f.field === 'vault') displayValue = vaults.find((v) => v.id === f.value)?.name ?? 'unknown_vault';
      return `${f.field} ${f.operator.replace('_', ' ')}${displayValue ? ` ${displayValue}` : ''}`;
    });
}

const DEFAULT_COLLECTION_COLOR = '#A855F7';

export default function SmartCollections() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { profile, refetch: refetchProfile } = useProfile();
  const { ownedVaults, sharedVaults } = useVaults();
  const { publications, tags, vaults, publicationTagsMap, publicationVaultsMap } = useAllPublications();
  const { collections, loading, createCollection, updateCollection, deleteCollection } = useSmartCollections();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCollection, setEditingCollection] = useState<SmartCollection | null>(null);
  const [deletingCollection, setDeletingCollection] = useState<SmartCollection | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);
  const [isVaultDialogOpen, setIsVaultDialogOpen] = useState(false);
  const [editingVault, setEditingVault] = useState<Vault | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  useFocusSearchShortcut(searchInputRef);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/');
    }
  }, [user, authLoading, navigate]);

  const filteredCollections = useMemo(() => {
    if (!searchQuery.trim()) return collections;
    const query = searchQuery.toLowerCase();
    return collections.filter((c) => c.name.toLowerCase().includes(query));
  }, [collections, searchQuery]);

  // Each collection's matching papers, worked out once per change rather than on every render.
  const matchesById = useMemo(() => new Map(collections.map((collection) => [
    collection.id,
    applyFilters(publications, collection.filters, publicationTagsMap, publicationVaultsMap),
  ])), [collections, publications, publicationTagsMap, publicationVaultsMap]);
  // Stats for the hero: rules, and distinct papers any collection matches.
  const ruleCount = collections.reduce((n, c) => n + c.filters.length, 0);
  const matchedPaperCount = useMemo(
    () => new Set([...matchesById.values()].flatMap((matches) => matches.map((p) => p.id))).size,
    [matchesById],
  );


  const openCreateDialog = () => {
    setEditingCollection(null);
    setDialogOpen(true);
  };

  const openEditDialog = (collection: SmartCollection) => {
    setEditingCollection(collection);
    setDialogOpen(true);
  };

  const handleSave = async (input: Parameters<typeof createCollection>[0]) => {
    const result = editingCollection
      ? await updateCollection(editingCollection.id, input)
      : await createCollection(input);
    if (!result) throw new Error('Failed to save smart collection');
  };

  const handleConfirmDelete = async () => {
    if (deletingCollection) {
      await deleteCollection(deletingCollection.id);
      setDeletingCollection(null);
    }
  };

  const { updateVault } = useVaultLifecycle();
  // Throws on failure, after a toast, so VaultDialog stays open.
  const handleSaveVault = async (data: Partial<Vault>) => {
    if (!editingVault) return;
    return updateVault(editingVault.id, data);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="flex min-h-screen bg-background">
      <SidebarDndBoundary
        vaults={ownedVaults}
        sharedVaults={sharedVaults}
        selectedVaultId={null}
        onSelectVault={(vaultId) => (vaultId ? navigate(`/vault/${vaultId}`) : navigate('/dashboard'))}
        onCreateVault={() => navigate('/dashboard?createVault=1')}
        isMobileOpen={isMobileSidebarOpen}
        onMobileClose={() => setIsMobileSidebarOpen(false)}
        profile={profile}
        onEditProfile={() => setIsProfileDialogOpen(true)}
        onEditVault={(vault) => {
          setEditingVault(vault);
          setIsVaultDialogOpen(true);
        }}
      />
      <main className="flex-1 lg:pl-72 min-w-0 flex flex-col min-h-screen">
        {!isMobileSidebarOpen && (
          <MobileMenuButton onClick={() => setIsMobileSidebarOpen(true)} className="fixed top-4 left-4 z-50" />
        )}

        {/* Hero: the codex/inbox treatment (#235), in the sidebar's purple→pink for smart collections. */}
        <div className="w-full border-b-2 border-border bg-gradient-to-b from-purple-500/5 via-pink-500/5 to-background">
          <div className="px-4 lg:px-8 py-10 sm:py-14 text-center">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-gradient-to-r from-purple-500/10 to-pink-500/10 border border-purple-500/20 mb-4">
              <Sparkles className="w-3.5 h-3.5 text-purple-500" />
              <span className="text-xs font-medium text-purple-500 font-mono">saved_filters</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold mb-3 font-mono">
              <span className="bg-gradient-to-r from-purple-400 to-pink-400 bg-clip-text text-transparent">smart_collections</span>
            </h1>
            <p className="text-muted-foreground font-mono text-sm sm:text-base max-w-2xl mx-auto mb-6">
              // filter rules that stay current automatically
            </p>
            <div className="flex flex-wrap justify-center gap-4 text-sm font-mono mb-6">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-purple-500" />
                <strong>{collections.length}</strong> collection{collections.length !== 1 ? 's' : ''}
              </span>
              <span className="inline-flex items-center gap-1.5 text-pink-500">
                <Filter className="w-3.5 h-3.5" />
                <strong>{ruleCount}</strong> rule{ruleCount !== 1 ? 's' : ''}
              </span>
              <span className="inline-flex items-center gap-1.5 text-neon-green">
                <FileText className="w-3.5 h-3.5" />
                <strong>{matchedPaperCount}</strong> paper{matchedPaperCount !== 1 ? 's' : ''} matched
              </span>
            </div>
            <Button onClick={openCreateDialog} variant="glow" className="font-mono">
              <Plus className="w-4 h-4 mr-2" />
              new_collection
            </Button>
          </div>
        </div>

        {/* Search */}
        {collections.length > 0 && (
          <div className="w-full border-b border-border bg-card/30 sticky top-0 z-10 backdrop-blur-xl">
            <div className="px-4 lg:px-8 py-4">
              <div className="relative max-w-3xl mx-auto">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="search_collections..."
                  className={cn("pl-11 font-mono", !searchQuery && "md:pr-16")}
                />
                <SearchKbdHint hidden={!!searchQuery} />
              </div>
            </div>
          </div>
        )}

        <div className="flex-1 px-4 lg:px-8 py-8">
          {loading && (
            <div className="flex items-center justify-center py-16">
              <LoadingSpinner />
            </div>
          )}

          {!loading && collections.length === 0 && (
            <div className="max-w-md mx-auto text-center py-16">
              <div className="w-16 h-16 mx-auto mb-5 rounded-2xl bg-gradient-to-br from-purple-500/20 to-pink-500/20 border border-purple-500/20 flex items-center justify-center">
                <Sparkles className="w-8 h-8 text-purple-500" />
              </div>
              <p className="font-mono text-muted-foreground">// no_smart_collections_yet</p>
              <p className="text-sm text-muted-foreground mt-2 mb-6">
                Save a set of filter rules, like a tag, a year range or a vault, and the collection keeps itself up to date as papers come and go.
              </p>
              <Button onClick={openCreateDialog} variant="glow" className="font-mono">
                <Plus className="w-4 h-4 mr-2" />
                new_collection
              </Button>
            </div>
          )}

          {!loading && collections.length > 0 && filteredCollections.length === 0 && (
            <div className="text-center py-16 text-muted-foreground font-mono">
              <p>// no_collections_match_your_search</p>
            </div>
          )}

          <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCollections.map((collection) => {
              const matchCount = matchesById.get(collection.id)?.length ?? 0;
              const rules = describeRules(collection, tags, vaults);
              // #rrggbb only: the tints below append an alpha byte to it.
              const color = /^#[0-9a-f]{6}$/i.test(collection.color ?? '') ? collection.color! : DEFAULT_COLLECTION_COLOR;

              return (
                <article
                  key={collection.id}
                  className="group relative overflow-hidden p-5 rounded-2xl border-2 border-border bg-card/50 hover:border-purple-500/30 hover:scale-[1.01] transition-all duration-200 cursor-pointer flex flex-col"
                  onClick={() => navigate(`/collections/${collection.id}`)}
                >
                  {/* The collection's own colour, as a strip and a tinted icon tile. */}
                  <div className="absolute inset-x-0 top-0 h-1 opacity-70 group-hover:opacity-100 transition-opacity" style={{ backgroundColor: color }} />
                  <div className="flex items-start gap-3 mb-3">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border"
                      style={{ backgroundColor: `${color}1f`, borderColor: `${color}40` }}
                    >
                      <Sparkles className="w-5 h-5" style={{ color }} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h2 className="font-bold font-mono truncate">{collection.name}</h2>
                      <p className="text-xs text-muted-foreground font-mono">
                        {rules.length}_rule{rules.length !== 1 ? 's' : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-2xl font-bold leading-none" style={{ color }}>{matchCount}</div>
                      <div className="text-xs text-muted-foreground font-mono mt-1">paper{matchCount !== 1 ? 's' : ''}</div>
                    </div>
                  </div>
                  {collection.description && (
                    <p className="text-sm text-foreground/80 line-clamp-2 mb-3">{collection.description}</p>
                  )}
                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {rules.length === 0 ? (
                      <span className="text-xs text-muted-foreground font-mono">// no_rules_yet</span>
                    ) : (
                      rules.slice(0, 4).map((rule, i) => (
                        <Badge key={i} variant="outline" className="text-xs font-mono font-normal max-w-full truncate">{rule}</Badge>
                      ))
                    )}
                    {rules.length > 4 && (
                      <Badge variant="outline" className="text-xs font-mono font-normal">+{rules.length - 4}</Badge>
                    )}
                  </div>
                  <div className="mt-auto flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                    <Button variant="ghost" size="icon" onClick={() => openEditDialog(collection)} aria-label="Edit">
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeletingCollection(collection)}
                      aria-label="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        <SmartCollectionDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          editingCollection={editingCollection}
          allPublications={publications}
          tags={tags}
          vaults={vaults}
          publicationTagsMap={publicationTagsMap}
          publicationVaultsMap={publicationVaultsMap}
          onSave={handleSave}
        />

        <ProfileDialog
          open={isProfileDialogOpen}
          onOpenChange={(open) => {
            setIsProfileDialogOpen(open);
            if (!open) {
              void refetchProfile();
            }
          }}
        />

        <VaultDialog
          open={isVaultDialogOpen}
          onOpenChange={setIsVaultDialogOpen}
          vault={editingVault}
          onSave={handleSaveVault}
          onUpdate={() => {}}
        />

        <AlertDialog open={!!deletingCollection} onOpenChange={(open) => !open && setDeletingCollection(null)}>
          <AlertDialogContent className="border-2 bg-card/95 backdrop-blur-xl">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-xl font-bold font-mono">delete_smart_collection?</AlertDialogTitle>
              <AlertDialogDescription className="font-mono text-sm">
                // this_deletes_the_saved_rules_for "{deletingCollection?.name}" — the publications themselves are never affected
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="font-mono">cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleConfirmDelete}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-mono"
              >
                delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </main>
    </div>
  );
}
