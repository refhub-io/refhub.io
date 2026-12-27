import { MobileMenuButton } from '@/components/layout/MobileMenuButton';
import { useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Vault } from '@/types/database';
import { topicToSlug } from '@/lib/codexDiscovery';
import type { CodexVault } from '@/lib/codexVaults';
import { useCodexTopicSuggestions, useCodexVaults } from '@/hooks/useCodexVaults';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { VirtualCardGrid } from '@/components/layout/VirtualCardGrid';
import { CodexVaultCard } from '@/components/codex/CodexVaultCard';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useVaults, useInvalidateVaults } from '@/hooks/useVaults';
import { useVaultFavorites } from '@/hooks/useVaultFavorites';
import { useVaultFork } from '@/hooks/useVaultFork';
import { useVaultLifecycle } from '@/hooks/useVaultLifecycle';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { LoadingSpinner, PageLoader } from '@/components/ui/loading';
import { SidebarDndBoundary } from '@/components/layout/SidebarDndBoundary';
import { PageLoadingShell } from '@/components/layout/PageLoadingShell';
import { ProfileDialog } from '@/components/profile/ProfileDialog';
import { VaultDialog } from '@/components/vaults/VaultDialog';
import { 
  Search, 
  FolderOpen,
  Filter,
  Library
} from 'lucide-react';
import { useFocusSearchShortcut } from '@/hooks/useFocusSearchShortcut';
import { SearchKbdHint } from '@/components/ui/KbdHint';
import { cn } from '@/lib/utils';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { showToast } from '@/lib/toast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export default function TheCodex() {
  useDocumentTitle('the codex');
  const { user, loading: authLoading } = useAuth();
  const { profile, refetch: refetchProfile } = useProfile();
  const { isFavorite, toggleFavorite } = useVaultFavorites();
  const { forkVault } = useVaultFork();
  const navigate = useNavigate();
  
  const { ownedVaults: userVaults, sharedVaults } = useVaults();
  const invalidateVaults = useInvalidateVaults();
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [forkingId, setForkingId] = useState<string | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);
  const [isVaultDialogOpen, setIsVaultDialogOpen] = useState(false);
  const [editingVault, setEditingVault] = useState<Vault | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  useFocusSearchShortcut(searchInputRef);

  // The database searches, filters, counts and pages the vaults (#275), through cached queries
  // (#265): a return visit shows the cards at once, and a new search keeps them until its own arrive.
  const debouncedSearch = useDebouncedValue(searchQuery, 250);
  const category = categoryFilter === 'all' ? null : categoryFilter;
  const { vaults, total, categories, loading, loadingMore, loadMore } = useCodexVaults(debouncedSearch, category);
  const { topics: topicSuggestions, loading: topicSuggestionsLoading } = useCodexTopicSuggestions(debouncedSearch);

  const handleFavorite = async (e: React.MouseEvent, vaultId: string) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (!user) {
      showToast({
        title: 'sign_in_required',
        description: 'Please sign in to favorite this vault.',
        severity: 'error',
      });
      return;
    }
    
    const success = await toggleFavorite(vaultId);
    if (success) {
      showToast({
        title: isFavorite(vaultId) ? 'removed_from_favorites' : 'added_to_favorites ❤️',
      });
    }
  };

  const handleFork = async (e: React.MouseEvent, vault: CodexVault) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (!user) {
      showToast({
        title: 'sign_in_required',
        description: 'Please sign in to fork this vault.',
        severity: 'error',
      });
      return;
    }

    // Don't allow forking own vaults
    if (vault.user_id === user.id) {
      showToast({
        title: 'cannot_fork_own_vault',
        description: 'You already own this vault.',
      });
      return;
    }
    
    setForkingId(vault.id);
    const newVault = await forkVault(vault as Vault);
    setForkingId(null);

    if (newVault) {
      void invalidateVaults();
      navigate('/dashboard');
    }
  };

  const { updateVault } = useVaultLifecycle();
  // Throws on failure, after a toast, so VaultDialog stays open.
  const handleSaveVault = async (data: Partial<Vault>) => {
    if (!editingVault) return;
    const updated = await updateVault(editingVault.id, data);
    setEditingVault(updated);
    return updated;
  };

  // Until sign-in is known, no layout: drawn signed-out first, the page would jump sideways when the
  // user arrives (the sidebar and its room come with them).
  if (authLoading) {
    return <PageLoadingShell message="loading_the_codex" />;
  }

  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar */}
      {user && (
        <SidebarDndBoundary
          vaults={userVaults}
          sharedVaults={sharedVaults}
          selectedVaultId={null}
          onSelectVault={(vaultId) => {
            if (vaultId) navigate(`/vault/${vaultId}`);
            else navigate('/dashboard');
          }}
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
      )}

      {/* Main content */}
      {/* min-w-0: as a flex item it would otherwise grow to its content's width (the one-line topic
          row), widening the page instead of letting the row scroll. */}
      <div className={`min-w-0 flex-1 ${user ? 'lg:pl-72' : ''}`}>
        <div className="min-h-screen flex flex-col">
          {/* Mobile menu button */}
          {user && !isMobileSidebarOpen && (
            <MobileMenuButton 
              onClick={() => setIsMobileSidebarOpen(true)}
              className="absolute top-2 left-2 z-10 sm:top-4 sm:left-4"
            />
          )}
          {/* Hero */}
          <div className="w-full border-b border-border bg-gradient-to-b from-primary/10 to-background">
            <div className="px-4 lg:px-8 py-4 sm:py-16 text-center">
              <div className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 border border-primary/20 mb-6">
                <Library className="w-4 h-4 text-primary" />
                <span className="text-sm font-medium text-primary font-mono">public_research_marketplace</span>
              </div>
              <h1 className="text-xl sm:text-4xl md:text-6xl font-bold mb-2 sm:mb-4 font-mono">
                <span className="text-gradient">the_codex</span>
              </h1>
              <p className="text-muted-foreground font-mono max-w-2xl mx-auto text-sm sm:text-lg sm:mb-2">
                discover curated literature collections from researchers worldwide
              </p>
              <p className="hidden sm:block text-muted-foreground font-mono text-sm">
                // browse • learn • cite
              </p>
            </div>
          </div>

          {/* Filters */}
          <div className="contents lg:block lg:w-full lg:border-b lg:border-border lg:bg-card/30">
            <div className="contents lg:block lg:px-8 lg:py-4">
              <div className="mobile-search-bar px-4 lg:px-0 flex gap-2 sm:gap-4 items-center justify-center">
                <div className="relative min-w-0 flex-1 max-w-2xl w-full">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    ref={searchInputRef}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="search collections"
                    placeholder="search_collections..."
                    className={cn("pl-10 font-mono placeholder:text-xs sm:placeholder:text-sm", !searchQuery && "md:pr-16")}
                  />
                  <SearchKbdHint hidden={!!searchQuery} />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Filter className="hidden sm:block w-4 h-4 text-muted-foreground" />
                  <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                    <SelectTrigger
                      aria-label={`category, ${categoryFilter === 'all' ? 'all_categories' : categoryFilter}`}
                      className={cn("w-12 px-2 sm:w-[180px] sm:px-3", categoryFilter !== 'all' && "border-primary bg-secondary")}
                    >
                      <Filter className="size-4 sm:hidden" />
                      <span className="max-sm:!hidden"><SelectValue placeholder="all_categories" /></span>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">all_categories</SelectItem>
                      {categories.map((category) => (
                        <SelectItem key={category} value={category}>
                          {category}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {/* One line, always there and the same height (loading, loaded, or no topics), so the
                  vaults below never move: topics scroll sideways rather than wrap. */}
              <div className="mt-3 flex h-6 w-full min-w-0 items-center justify-[safe_center] gap-2 overflow-x-auto overflow-y-hidden px-4 scrollbar-none lg:px-0">
                {topicSuggestionsLoading && topicSuggestions.length === 0 ? (
                  <span className="font-mono text-xs text-muted-foreground">loading_topics...</span>
                ) : topicSuggestions
                  .filter((t) => !searchQuery || t.includes(searchQuery.toLowerCase()))
                  .slice(0, 12)
                  .map((topic) => (
                    <Link key={topic} to={`/codex/topic/${topicToSlug(topic)}`}>
                      <Badge variant="secondary" className="shrink-0 whitespace-nowrap font-mono text-xs hover:opacity-80">{topic}</Badge>
                    </Link>
                  ))}
              </div>
            </div>
          </div>

          {/* Content */}
          <main className="w-full">
            <div className="px-4 lg:px-8 py-8">
        {loading ? (
          <PageLoader message="loading_the_codex" />
        ) : vaults.length === 0 ? (
          <div className="text-center py-16">
            <FolderOpen className="w-16 h-16 text-muted-foreground/50 mx-auto mb-4" />
            <p className="text-muted-foreground font-mono text-lg mb-2">
              {searchQuery || categoryFilter !== 'all' 
                ? '// no collections match your search' 
                : '// the codex awaits its first entry'}
            </p>
            <p className="text-muted-foreground text-sm font-mono">
              publish your vault to share it with the world
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-6">
              <p className="text-sm text-muted-foreground font-mono">
                // {total} collection{total !== 1 ? 's' : ''} found
              </p>
            </div>
            <VirtualCardGrid
              items={vaults}
              getKey={(vault) => vault.id}
              onEndReached={loadMore}
              renderItem={(vault) => (
                <CodexVaultCard
                  vault={vault}
                  canAct={!!user}
                  isOwn={!!user && vault.user_id === user.id}
                  favorite={isFavorite(vault.id)}
                  forking={forkingId === vault.id}
                  onFavorite={handleFavorite}
                  onFork={handleFork}
                />
              )}
            />
            {loadingMore && (
              <div className="flex justify-center py-6">
                <LoadingSpinner fixedWidth />
              </div>
            )}
          </>
        )}
            </div>
          </main>
        </div>
      </div>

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
    </div>
  );
}
