import { useEffect, useMemo, useState } from 'react';
import { PageLoadingShell } from '@/components/layout/PageLoadingShell';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import { cn } from '@/lib/utils';
import {
  slugToTopic,
  sortTopicMatches,
  type TopicMatch,
  type TopicSortMode,
} from '@/lib/codexDiscovery';
import { fetchCodexTopicSummary, type CodexTopicSummary } from '@/lib/codexTopicPaging';
import { usePagedCodexTopic } from '@/hooks/usePagedCodexTopic';
import { persistedVaultQuery } from '@/lib/vaultPaging';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useVaults } from '@/hooks/useVaults';
import { useVaultLifecycle } from '@/hooks/useVaultLifecycle';
import { SidebarDndBoundary } from '@/components/layout/SidebarDndBoundary';
import { MobileMenuButton } from '@/components/layout/MobileMenuButton';
import { usePublicColumns } from '@/hooks/usePublicColumns';
import { PublicationList } from '@/components/publications/PublicationList';
import { PublicationViewDialog } from '@/components/publications/PublicationViewDialog';
import { ExportDialog } from '@/components/publications/ExportDialog';
import { ProfileDialog } from '@/components/profile/ProfileDialog';
import { VaultDialog } from '@/components/vaults/VaultDialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import TopicSummaryPanel from '@/components/codex/TopicSummaryPanel';
import MatchProvenanceList from '@/components/codex/MatchProvenanceList';
import { ArrowLeft, ArrowUpDown, ChevronDown, ChevronRight, Scroll } from 'lucide-react';
import type { Publication, Vault, Tag } from '@/types/database';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

type PagedTopicList = ReturnType<typeof usePagedCodexTopic>;

/** The loaded papers as matches, for "why these matched": each with its vault, when that vault is known. */
function toTopicMatches(
  papers: PagedTopicList['papers'],
  signals: PagedTopicList['signals'],
  vaultIds: PagedTopicList['vaultIds'],
  vaultsById: Map<string, TopicMatch['vault']>,
): TopicMatch[] {
  return papers.flatMap((publication) => {
    const vault = vaultsById.get(vaultIds[publication.id]);
    return vault ? [{ publication, vault, signals: signals[publication.id] ?? [] }] : [];
  });
}

export default function CodexTopic() {
  const { topicSlug } = useParams();
  const navigate = useNavigate();
  const topic = topicSlug ? slugToTopic(topicSlug) : '';
  useDocumentTitle(topic ? `${topic} · the codex` : null);
  // The properties visitors see on topic pages (public defaults), shared by both lists.
  const topicColumns = usePublicColumns('topic');

  const { user, loading: authLoading } = useAuth();
  const { profile, refetch: refetchProfile } = useProfile();
  const { ownedVaults, sharedVaults } = useVaults();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [topicContextOpen, setTopicContextOpen] = useState(false);
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);
  const [isVaultDialogOpen, setIsVaultDialogOpen] = useState(false);
  const [editingVault, setEditingVault] = useState<Vault | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [summary, setSummary] = useState<CodexTopicSummary | null>(null);
  const [sortMode, setSortMode] = useState<TopicSortMode>('relevance');
  const [viewingPublication, setViewingPublication] = useState<Publication | null>(null);
  const [exportPublications, setExportPublications] = useState<Publication[]>([]);

  // The topic's counts, related topics, vaults, popularity and curators, in one small call; the two
  // lists come a page at a time (#295). The page used to load the topic's whole slice of the public
  // corpus, about 4 MB for the largest topics, and work the matches out here.
  useEffect(() => {
    if (!topic) return;
    let cancelled = false;
    setLoading(true);
    setError(false);
    // Reset per-topic state up front: navigating topic-to-topic (related-topic chips, vault links)
    // must not leave the previous topic's summary under the new heading while this one loads.
    setSummary(null);
    fetchCodexTopicSummary(supabase, topic).then(
      (loaded) => { if (!cancelled) setSummary(loaded); },
      (err) => {
        logger.error('CodexTopic', 'Error fetching discovery data:', err);
        if (!cancelled) setError(true);
      },
    ).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [topic]);

  const [initialQuery] = useState(persistedVaultQuery);
  // The lists load alongside the summary, not after it: waiting for its totals held the first rows
  // back by the summary's whole round trip. The page shows each list once the summary says it has rows.
  const directList = usePagedCodexTopic(topic || null, true, initialQuery);
  const relatedList = usePagedCodexTopic(topic || null, false, initialQuery);

  const vaultsById = useMemo(() => new Map((summary?.vaults ?? []).map((v) => [v.id, v])), [summary]);
  const vaultPopularity = useMemo(() => summary?.popularity ?? {}, [summary]);
  const curatorsByOwnerId = summary?.curatorsByOwnerId ?? {};
  const directMatches = useMemo(() => toTopicMatches(directList.papers, directList.signals, directList.vaultIds, vaultsById),
    [directList.papers, directList.signals, directList.vaultIds, vaultsById]);
  const citationOnlyMatches = useMemo(() => toTopicMatches(relatedList.papers, relatedList.signals, relatedList.vaultIds, vaultsById),
    [relatedList.papers, relatedList.signals, relatedList.vaultIds, vaultsById]);

  // The topic's sort orders "why these matched", over the matches loaded so far.
  const sortedDirectMatches = useMemo(
    () => sortTopicMatches(directMatches, sortMode, vaultPopularity, directList.citations),
    [directMatches, sortMode, vaultPopularity, directList.citations],
  );

  const matchedVaults = useMemo(() => {
    const byId = new Map<string, Vault>();
    directMatches.forEach((m) => byId.set(m.vault.id, m.vault));
    return Array.from(byId.values());
  }, [directMatches]);

  const publicationVaultsMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    directMatches.forEach((m) => { map[m.publication.id] = [m.vault.id]; });
    return map;
  }, [directMatches]);

  const citationOnlyVaults = useMemo(() => {
    const byId = new Map<string, Vault>();
    citationOnlyMatches.forEach((m) => byId.set(m.vault.id, m.vault));
    return Array.from(byId.values());
  }, [citationOnlyMatches]);

  const citationOnlyVaultsMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    citationOnlyMatches.forEach((m) => { map[m.publication.id] = [m.vault.id]; });
    return map;
  }, [citationOnlyMatches]);

  const relatedTopics = summary?.relatedTopics ?? [];
  const newInLast30Days = summary?.newInLast30Days ?? 0;

  // Tag badges on this page come from each match's `signals`, not FilterBuilder's tag picker.
  const tagsForList: Tag[] = [];

  const { updateVault } = useVaultLifecycle();
  // Throws on failure, after a toast, so VaultDialog stays open.
  const handleSaveVault = async (data: Partial<Vault>) => {
    if (!editingVault) return;
    return updateVault(editingVault.id, data);
  };

  // Until sign-in is known, no layout: drawn signed-out first, the page would jump sideways when the
  // user arrives (the sidebar and its room come with them).
  if (authLoading) {
    return <PageLoadingShell message="loading_topic" />;
  }

  if (loading) {
    return <PageLoadingShell message="loading_topic" />;
  }

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-muted-foreground font-mono text-sm">// could_not_load_this_topic</p>
        <Link to="/codex" className="text-sm underline">back to the codex</Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex">
      {user && (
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
      )}
      <main className={`flex-1 min-w-0 flex flex-col min-h-screen ${user ? 'lg:pl-72' : ''}`}>
        <div className="border-b border-border bg-card/50 backdrop-blur-xl px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <Link
                to="/codex"
                aria-label="Back to codex"
                className="inline-flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div className="w-6 h-6 rounded-lg flex items-center justify-center border border-primary/40 bg-primary/10 text-primary shrink-0">
                <Scroll className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Desktop: topic context inline on the same line, scrolling
                horizontally instead of wrapping to a second row. Mobile
                gets its own collapsible row below (see the toggle button
                and panel further down) so it doesn't push the paper list
                below the fold. */}
            <div className="hidden lg:flex flex-1 min-w-0 items-center gap-x-5 overflow-x-auto scrollbar-thin py-0.5">
              <TopicSummaryPanel
                relatedTopics={relatedTopics}
                newInLast30Days={newInLast30Days}
                nowrap
              />
            </div>

            <div className="flex items-center gap-2 shrink-0 lg:ml-auto">
              <button
                type="button"
                onClick={() => setTopicContextOpen((o) => !o)}
                className="lg:hidden inline-flex items-center gap-1.5 text-xs font-mono text-muted-foreground/70 hover:text-foreground transition-colors"
                aria-expanded={topicContextOpen}
              >
                {topicContextOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                // context
                <Badge variant="outline" className="font-mono text-[10px]">
                  {relatedTopics.length}
                </Badge>
              </button>

              {(summary?.directTotal ?? 0) > 0 && (
                <Select value={sortMode} onValueChange={(value) => setSortMode(value as TopicSortMode)}>
                  <SelectTrigger
                    aria-label="Sort topic papers"
                    className="h-7 w-auto gap-1.5 rounded-full text-xs font-mono shrink-0 px-2 lg:px-3"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden lg:inline"><SelectValue /></span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="relevance" className="text-xs font-mono">sort: relevance</SelectItem>
                    <SelectItem value="recent" className="text-xs font-mono">sort: recent</SelectItem>
                    <SelectItem value="popular" className="text-xs font-mono">sort: most forked/favorited</SelectItem>
                    <SelectItem value="connected" className="text-xs font-mono">sort: most connected</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>

          {/* Mobile-only: collapsible topic context, still allowed to wrap
              since mobile has no room for a scrolling single line. */}
          <div className={cn(
            "lg:hidden flex flex-wrap items-center gap-x-5 gap-y-2 mt-3",
            !topicContextOpen && "hidden"
          )}>
            <TopicSummaryPanel
              relatedTopics={relatedTopics}
              newInLast30Days={newInLast30Days}
            />
          </div>
        </div>

        {(summary?.directTotal ?? 0) === 0 ? (
          <div className="p-8 text-center">
            {user && (
              <MobileMenuButton onClick={() => setIsMobileSidebarOpen(true)} className="mb-4" />
            )}
            <p className="text-muted-foreground font-mono text-sm">// no_public_papers_match_this_topic_yet</p>
          </div>
        ) : (
          <>
            <MatchProvenanceList
              matches={sortedDirectMatches}
              total={summary?.directTotal}
              curatorsByOwnerId={curatorsByOwnerId}
              onOpenPublication={(pub) => setViewingPublication(pub)}
            />
            <PublicationList
              publications={directList.papers}
              paged={directList.source}
              isLoadingPublications={!directList.loaded}
              tags={tagsForList}
              vaults={matchedVaults}
              publicationVaultsMap={publicationVaultsMap}
              publicationTagsMap={{}}
              relationsCountMap={{}}
              selectedVault={null}
              columns={topicColumns}
              listTitle={topic}
              onOpenPublication={(pub) => setViewingPublication(pub)}
              publicationActionLabel="view"
              onExportBibtex={(pubs) => {
                if (pubs.length > 0) setExportPublications(pubs);
              }}
              onMobileMenuOpen={() => setIsMobileSidebarOpen(true)}
            />
          </>
        )}

        {/* below the main list, and only once it has loaded: drawn earlier, the list filling in pushed it down */}
        {directList.loaded && (summary?.relatedTotal ?? 0) > 0 && (
          <div className="border-t border-border">
            <div className="px-4 pt-6 pb-2">
              <h2 className="text-sm font-mono text-muted-foreground">// related_via_citation</h2>
              <p className="text-xs text-muted-foreground/70">
                cited by a direct match — not tagged or keyworded with "{topic}" itself
              </p>
            </div>
            <MatchProvenanceList
              matches={citationOnlyMatches}
              total={summary?.relatedTotal}
              curatorsByOwnerId={curatorsByOwnerId}
              onOpenPublication={(pub) => setViewingPublication(pub)}
            />
            <PublicationList
              publications={relatedList.papers}
              paged={relatedList.source}
              isLoadingPublications={!relatedList.loaded}
              tags={tagsForList}
              vaults={citationOnlyVaults}
              publicationVaultsMap={citationOnlyVaultsMap}
              publicationTagsMap={{}}
              relationsCountMap={{}}
              selectedVault={null}
              columns={topicColumns}
              listTitle={`related to ${topic}`}
              onOpenPublication={(pub) => setViewingPublication(pub)}
              publicationActionLabel="view"
              onExportBibtex={(pubs) => {
                if (pubs.length > 0) setExportPublications(pubs);
              }}
              onMobileMenuOpen={() => setIsMobileSidebarOpen(true)}
            />
          </div>
        )}
      </main>

      <PublicationViewDialog
        open={!!viewingPublication}
        onOpenChange={(open) => {
          if (!open) setViewingPublication(null);
        }}
        publication={viewingPublication}
        tags={[]}
        allTags={[]}
        onExport={(publication) => setExportPublications([publication])}
      />

      <ExportDialog
        open={exportPublications.length > 0}
        onOpenChange={(open) => {
          if (!open) setExportPublications([]);
        }}
        publications={exportPublications}
        vaultName={topic}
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
    </div>
  );
}
