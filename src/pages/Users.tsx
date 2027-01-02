import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useAppShell } from '@/components/layout/appShellContext';
import { MobileMenuButton } from '@/components/layout/MobileMenuButton';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { LoadingSpinner, PageLoader } from '@/components/ui/loading';
import { 
  Search, 
  Users as UsersIcon,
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
import type { ResearcherSort } from '@/lib/researchers';
import { useResearchers } from '@/hooks/useResearchers';
import { useFocusSearchShortcut } from '@/hooks/useFocusSearchShortcut';
import { SearchKbdHint } from '@/components/ui/KbdHint';
import { cn } from '@/lib/utils';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';

// Three columns from lg, as the grid had.
const RESEARCHER_COLUMNS = { base: 1, md: 2, lg: 3 };

const SORT_LABELS: Record<ResearcherSort, string> = {
  joined: 'recently_joined',
  name: 'name_asc',
  publications: 'most_publications',
  vaults: 'most_vaults',
};

export default function Users() {
  const { user } = useAuth();
  const { isMobileMenuOpen, openMobileMenu } = useAppShell();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<ResearcherSort>('joined');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Ctrl+K (⌘K on a Mac) focuses the researcher search.
  useFocusSearchShortcut(searchInputRef);

  // The database searches, sorts and pages the directory (#275), through a cached query (#265): a
  // return visit shows the cards at once, and a new search keeps them until its own arrive.
  const debouncedSearch = useDebouncedValue(searchQuery, 250);
  const { researchers, total, loading, loadingMore, loadMore } = useResearchers(debouncedSearch, sortBy, !!user);

  return (
    <div className="flex-1 min-w-0">
        <div className="min-h-screen flex flex-col">
          {/* Mobile menu button, as on the codex */}
          {!isMobileMenuOpen && (
            <MobileMenuButton onClick={openMobileMenu} className="absolute top-2 left-2 z-10 sm:top-4 sm:left-4" />
          )}

          {/* Hero: the codex/inbox treatment (#235), in the sidebar's rose→pink for researchers. */}
          <div className="w-full border-b border-border bg-gradient-to-b from-primary/10 to-background">
            <div className="px-4 lg:px-8 py-4 sm:py-14 text-center">
              <div className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 border border-primary/20 mb-4">
                <UsersIcon className="w-3.5 h-3.5 text-primary" />
                <span className="text-xs font-medium text-primary font-mono">research_community</span>
              </div>
              <h1 className="px-9 sm:px-0 text-xl sm:text-4xl font-bold mb-2 sm:mb-3 font-mono [overflow-wrap:anywhere]">
                <span className="text-gradient">researchers</span>
              </h1>
              <p className="text-muted-foreground font-mono text-sm sm:text-base max-w-2xl mx-auto mb-3 sm:mb-6">
                // find people • browse their public vaults
              </p>
              <div className="flex flex-wrap justify-center gap-2 sm:gap-4 text-xs sm:text-sm font-mono">
                <span className="inline-flex items-center gap-1.5">
                  <UsersIcon className="w-3.5 h-3.5 text-primary" />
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
                    className={cn("pl-11 font-mono", !searchQuery && "md:pr-16")}
                  />
<SearchKbdHint hidden={!!searchQuery} />
                </div>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" className="h-9 w-9 shrink-0" aria-label="sort">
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
          <div className="flex-1 px-4 lg:px-8 py-8">
            {/* Users Grid */}
            {loading ? (
              <PageLoader message="loading_researchers" />
            ) : researchers.length === 0 ? (
              <div className="text-center py-16">
                <BibbiReaction mood={searchQuery ? 'searching' : 'smiling'} size="lg" className="mb-4" />
                <p className="text-muted-foreground font-mono text-lg mb-2">
                  {searchQuery ? '// no_researchers_match_search' : '// no_researchers_yet'}
                </p>
              </div>
            ) : (
              <div className="max-w-6xl mx-auto">
                {/* the card names are h3s under the page's h1: a heading between them keeps the order */}
                <h2 className="sr-only">researchers</h2>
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
                    <LoadingSpinner fixedWidth />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
    </div>
  );
}
