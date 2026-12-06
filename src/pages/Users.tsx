import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { logger } from '@/lib/logger';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useVaults } from '@/hooks/useVaults';
import { Vault } from '@/types/database';
import { SidebarDndBoundary } from '@/components/layout/SidebarDndBoundary';
import { MobileMenuButton } from '@/components/layout/MobileMenuButton';
import { ProfileDialog } from '@/components/profile/ProfileDialog';
import { VaultDialog } from '@/components/vaults/VaultDialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Loader, LoadingSpinner } from '@/components/ui/loading';
import { getPageCache, setPageCache, hasPageCache } from '@/lib/pageCache';
import { 
  Search, 
  Users as UsersIcon,
  Command,
  SortAsc
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ResearcherCard } from '@/components/profile/ResearcherCard';
import { VirtualCardGrid } from '@/components/layout/VirtualCardGrid';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { RESEARCHERS_PAGE_SIZE, fetchResearchersPage, type ResearcherCardData, type ResearcherSort } from '@/lib/researchers';
import { useHotkeys } from '@/hooks/useKeyboardNavigation';
import { useVaultLifecycle } from '@/hooks/useVaultLifecycle';

interface UsersCache {
  researchers: ResearcherCardData[];
  total: number;
}

// Three columns from lg, as the grid had.
const RESEARCHER_COLUMNS = { base: 1, md: 2, lg: 3 };

const SORT_LABELS: Record<ResearcherSort, string> = {
  joined: 'recently_joined',
  name: 'name_asc',
  publications: 'most_publications',
  vaults: 'most_vaults',
};

export default function Users() {
  const { user, loading: authLoading } = useAuth();
  const { profile } = useProfile();
  const { ownedVaults: vaults, sharedVaults } = useVaults();
  const navigate = useNavigate();

  // Check for cached data to skip loading screen on return visits
  const hasCachedData = useRef(hasPageCache('users'));

  const [researchers, setResearchers] = useState<ResearcherCardData[]>([]);
  // Every researcher matching the search, not just the pages loaded so far.
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(!hasCachedData.current);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<ResearcherSort>('joined');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);
  const [isVaultDialogOpen, setIsVaultDialogOpen] = useState(false);
  const [editingVault, setEditingVault] = useState<Vault | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/'); // Redirect to root page instead of auth page
    }
  }, [user, authLoading, navigate]);

  // Ctrl+K / Cmd+K focuses the researcher search
  useHotkeys(
    'global',
    [
      {
        combo: 'Meta+k',
        description: 'Focus search',
        allowInInput: true,
        handler: () => {
          searchInputRef.current?.focus();
          return true;
        },
      },
    ],
    [],
  );

  // The database searches, sorts and pages the directory (#275). The page used to load every
  // completed profile, which PostgREST stops at 1,000 rows, and sort them in the browser.
  const debouncedSearch = useDebouncedValue(searchQuery, 250);
  // The newest first-page request. An older one's answer, or a page loaded for it, is dropped.
  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const loadFirstPage = useCallback(async (silent: boolean) => {
    const request = ++requestRef.current;
    if (!silent) setLoading(true);
    try {
      const page = await fetchResearchersPage(supabase, { search: debouncedSearch, sort: sortBy });
      if (request !== requestRef.current) return;
      setResearchers(page.researchers);
      setTotal(page.total);
    } catch (error) {
      logger.error('Users', 'Error fetching users:', error);
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [debouncedSearch, sortBy]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || researchers.length >= total) return;
    const request = requestRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = await fetchResearchersPage(supabase, { search: debouncedSearch, sort: sortBy, offset: researchers.length });
      if (request !== requestRef.current) return;
      setResearchers((current) => [...current, ...page.researchers.filter((r) => !current.some((c) => c.user_id === r.user_id))]);
      setTotal(page.total);
    } catch (error) {
      logger.error('Users', 'Error fetching more users:', error);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [researchers.length, total, debouncedSearch, sortBy]);

  // The first page, again whenever the search or the sort changes. Only a first visit without a
  // cache shows the loader; afterwards the cards stay until the new ones arrive.
  const shownOnceRef = useRef(hasCachedData.current);
  useEffect(() => {
    if (!user) return;
    void loadFirstPage(shownOnceRef.current);
    shownOnceRef.current = true;
  }, [user, loadFirstPage]);

  // Save the default view (no search, newest first) to the cache.
  useEffect(() => {
    if (user && researchers.length > 0 && !loading && !debouncedSearch && sortBy === 'joined') {
      setPageCache<UsersCache>('users', { researchers: researchers.slice(0, RESEARCHERS_PAGE_SIZE), total }, user.id);
    }
  }, [user, researchers, total, loading, debouncedSearch, sortBy]);

  // Restore from cache on mount if available
  useEffect(() => {
    if (hasCachedData.current && user) {
      const cached = getPageCache<UsersCache>('users', user.id);
      if (cached?.researchers) {
        setResearchers(cached.researchers);
        setTotal(cached.total ?? cached.researchers.length);
      }
    }
  }, [user]);

  const { updateVault } = useVaultLifecycle();
  // Throws on failure, after a toast, so VaultDialog stays open.
  const handleSaveVault = async (data: Partial<Vault>) => {
    if (!editingVault) return;
    const updated = await updateVault(editingVault.id, data);
    setEditingVault(updated);
    return updated;
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader message="loading_researchers" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex">
      {user && (
        <SidebarDndBoundary
          vaults={vaults}
          sharedVaults={sharedVaults}
          selectedVaultId={null}
          onSelectVault={(vaultId) => { if (vaultId) navigate(`/vault/${vaultId}`); else navigate('/dashboard'); }}
          onCreateVault={() => navigate('/dashboard')}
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

      <div className={`flex-1 ${user ? 'lg:pl-72' : ''}`}>
        <div className="min-h-screen flex flex-col">
          {/* Mobile menu button - fixed position, as on the codex */}
          {user && !isMobileSidebarOpen && (
            <MobileMenuButton onClick={() => setIsMobileSidebarOpen(true)} className="fixed top-4 left-4 z-50" />
          )}

          {/* Hero: the codex/inbox treatment (#235), in the sidebar's rose→pink for researchers. */}
          <div className="w-full border-b-2 border-border bg-gradient-to-b from-rose-500/5 via-pink-500/5 to-background">
            <div className="px-4 lg:px-8 py-10 sm:py-14 text-center">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-gradient-to-r from-rose-500/10 to-pink-500/10 border border-rose-500/20 mb-4">
                <UsersIcon className="w-3.5 h-3.5 text-rose-500" />
                <span className="text-xs font-medium text-rose-500 font-mono">research_community</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold mb-3 font-mono">
                <span className="bg-gradient-to-r from-rose-400 to-pink-400 bg-clip-text text-transparent">researchers</span>
              </h1>
              <p className="text-muted-foreground font-mono text-sm sm:text-base max-w-2xl mx-auto mb-6">
                // find people • browse their public vaults
              </p>
              <div className="flex flex-wrap justify-center gap-4 text-sm font-mono">
                <span className="inline-flex items-center gap-1.5">
                  <UsersIcon className="w-3.5 h-3.5 text-rose-500" />
                  <strong>{total}</strong> researcher{total !== 1 ? 's' : ''}
                </span>
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <SortAsc className="w-3.5 h-3.5" />
                  {SORT_LABELS[sortBy]}
                </span>
              </div>
            </div>
          </div>

          {/* Search and sort */}
          <div className="w-full border-b border-border bg-card/30 sticky top-0 z-10 backdrop-blur-xl">
            <div className="px-4 lg:px-8 py-4">
              <div className="flex items-center gap-3 max-w-3xl mx-auto">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    ref={searchInputRef}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="search_researchers..."
                    className="pl-11 font-mono"
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 hidden lg:flex items-center gap-1 text-xs text-muted-foreground border border-border rounded-md px-1.5 py-0.5">
                    <Command className="w-3 h-3" />
                    <span>K</span>
                  </div>
                </div>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" className="h-9 w-9 shrink-0" aria-label="sort_researchers">
                      <SortAsc className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="font-mono">
                    {(Object.keys(SORT_LABELS) as ResearcherSort[]).map((sort) => (
                      <DropdownMenuItem key={sort} onClick={() => setSortBy(sort)}>
                        {SORT_LABELS[sort]}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </div>

          {/* Content */}
          <main className="flex-1 px-4 lg:px-8 py-8">
            {/* Users Grid */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <div className="flex flex-col items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-primary flex items-center justify-center shadow-lg animate-pulse">
                    <UsersIcon className="w-8 h-8 text-white" />
                  </div>
                  <p className="text-muted-foreground font-mono text-sm">// loading_researchers...</p>
                </div>
              </div>
            ) : researchers.length === 0 ? (
              <div className="text-center py-16">
                <UsersIcon className="w-16 h-16 text-muted-foreground/50 mx-auto mb-4" />
                <p className="text-muted-foreground font-mono text-lg mb-2">
                  {searchQuery ? '// no_researchers_match_search' : '// no_researchers_yet'}
                </p>
              </div>
            ) : (
              <div className="max-w-6xl mx-auto">
                <VirtualCardGrid
                  items={researchers}
                  getKey={(researcher) => researcher.user_id}
                  columns={RESEARCHER_COLUMNS}
                  estimateRowHeight={300}
                  onEndReached={loadMore}
                  renderItem={(researcher) => (
                    <ResearcherCard
                      researcher={researcher}
                      onOpen={(r) => navigate(`/profile/${r.username ?? r.user_id}`)}
                    />
                  )}
                />
                {loadingMore && (
                  <div className="flex justify-center py-6">
                    <LoadingSpinner />
                  </div>
                )}
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Profile Dialog */}
      {user && (
        <ProfileDialog
          open={isProfileDialogOpen}
          onOpenChange={setIsProfileDialogOpen}
        />
      )}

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
