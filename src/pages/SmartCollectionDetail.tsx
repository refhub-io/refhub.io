import { NotFoundMessage } from '@/components/layout/NotFoundMessage';
import { useState, useMemo, useEffect } from 'react';
import { PageLoader } from '@/components/ui/loading';
import { PageLoadingShell } from '@/components/layout/PageLoadingShell';
import { useNavigate, useParams } from 'react-router-dom';
import { SidebarDndBoundary } from '@/components/layout/SidebarDndBoundary';
import { MobileMenuButton } from '@/components/layout/MobileMenuButton';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ArrowLeft, Pencil, Sparkles } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useLibraryScope } from '@/hooks/useLibraryScope';
import { usePagedLibrary } from '@/hooks/usePagedLibrary';
import { useLibraryFilterCounts } from '@/hooks/useLibraryFilterCounts';
import { fetchAllVaultPapers, persistedVaultQuery } from '@/lib/vaultPaging';
import { findSharedPublications } from '@/lib/sharedPublications';
import { handleError } from '@/lib/toast';
import { useSmartCollections } from '@/hooks/useSmartCollections';
import { useVaultLifecycle } from '@/hooks/useVaultLifecycle';
import { supabase } from '@/integrations/supabase/client';
import { PublicationList } from '@/components/publications/PublicationList';
import { SmartCollectionDialog } from '@/components/collections/SmartCollectionDialog';
import { ProfileDialog } from '@/components/profile/ProfileDialog';
import { VaultDialog } from '@/components/vaults/VaultDialog';
import { VaultAugmentDialog, type AugmentTab } from '@/components/publications/VaultAugmentDialog';
import { exportMultipleToBibtex, downloadBibtex } from '@/lib/bibtex';
import type { SSPaper } from '@/lib/semanticScholar';
import type { Publication, Vault } from '@/types/database';
import { showToast } from '@/lib/toast';

const RULE_HINTS: Record<string, string> = {
  year: 'try loosening the year range',
  tags: 'try removing a tag rule',
  vault: 'try removing the vault rule',
  reading_state: 'try removing the reading-state rule',
};

export default function SmartCollectionDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { profile, refetch: refetchProfile } = useProfile();
  const { ownedVaults, sharedVaults, vaults, tags, sharedVaultRoles } = useLibraryScope();
  const { collections, loading: collectionsLoading, updateCollection } = useSmartCollections();
  const collection = collections.find((c) => c.id === id) ?? null;
  // The collection's papers a page at a time (#295): its rules run on the server, with the list's
  // own search and filters on top.
  const [initialQuery] = useState(persistedVaultQuery);
  const paged = usePagedLibrary(collection && user ? user.id : null, initialQuery, collection?.filters);
  // Whether the rules match anything at all, whatever the list's own search: the empty state.
  const ruleSets = useMemo(() => (collection ? [collection.filters] : null), [collection]);
  const collectionCount = useLibraryFilterCounts(ruleSets)?.counts[0] ?? null;
  const sharedPublications = useMemo(
    () => findSharedPublications(paged.papers, paged.vaultsMap, { userId: user?.id, vaults, sharedVaultRoles }),
    [paged.papers, paged.vaultsMap, user?.id, vaults, sharedVaultRoles],
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);
  const [isVaultDialogOpen, setIsVaultDialogOpen] = useState(false);
  const [editingVault, setEditingVault] = useState<Vault | null>(null);

  // A smart collection has no membership to add newly-discovered papers into
  // (it's filter rules, not a container) — unlike a vault. "Discover" here
  // asks which of the user's own vaults a found paper should actually land
  // in, then runs the same Semantic Scholar dialog vault pages already use.
  const [isVaultPickerOpen, setIsVaultPickerOpen] = useState(false);
  const [augmentSeedPublications, setAugmentSeedPublications] = useState<Publication[]>([]);
  const [targetVaultId, setTargetVaultId] = useState<string | null>(null);
  const [isAugmentDialogOpen, setIsAugmentDialogOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/');
    }
  }, [user, authLoading, navigate]);

  const handleExportBibtex = (pubs: Publication[]) => {
    if (pubs.length === 0) return;
    downloadBibtex(exportMultipleToBibtex(pubs), `${collection?.name ?? 'smart-collection'}.bib`);
  };

  const { updateVault } = useVaultLifecycle();
  // Throws on failure, after a toast, so VaultDialog stays open.
  const handleSaveVault = async (data: Partial<Vault>) => {
    if (!editingVault) return;
    return updateVault(editingVault.id, data);
  };

  // The paper picker for "add this Semantic Scholar result" only needs to
  // dedupe against whatever's already in the chosen target vault, not the
  // whole cross-vault publication set: loaded when a vault is picked.
  const [targetVaultPublications, setTargetVaultPublications] = useState<Publication[]>([]);
  useEffect(() => {
    setTargetVaultPublications([]);
    if (!targetVaultId) return;
    let cancelled = false;
    fetchAllVaultPapers(supabase, targetVaultId).then(
      (papers) => { if (!cancelled) setTargetVaultPublications(papers); },
      (err) => { if (!cancelled) handleError(err, "loading the vault's papers"); },
    );
    return () => { cancelled = true; };
  }, [targetVaultId]);

  const handleAddSSPaper = async (paper: SSPaper, _tab: AugmentTab, _sourcePublicationIds: string[]) => {
    if (!user || !targetVaultId) return;
    const { error } = await supabase.from('vault_publications').insert({
      vault_id: targetVaultId,
      created_by: user.id,
      title: paper.title,
      authors: paper.authors.map((a) => a.name),
      year: paper.year,
      doi: paper.externalIds?.DOI ?? null,
      url: paper.externalIds?.DOI ? `https://doi.org/${paper.externalIds.DOI}` : null,
      publication_type: 'article',
      abstract: paper.abstract,
      pdf_url: paper.openAccessPdfUrl,
      reading_state: 'unread',
    });
    if (error) throw error;
    showToast({ title: 'paper_added ✨' });
    void paged.refresh();
  };

  if (authLoading) {
    return <PageLoadingShell message="loading_collection" />;
  }

  if (!user) {
    return null;
  }

  const loading = collectionsLoading || (collection != null && collectionCount === null);

  if (!loading && !collection) {
    return (
      <main className="flex min-h-screen items-center bg-background">
        <NotFoundMessage subject="smart collection">
          <Button onClick={() => navigate('/collections')} className="rounded-full font-mono">
            <ArrowLeft /> back_to_collections
          </Button>
        </NotFoundMessage>
      </main>
    );
  }

  const emptyRuleHint = collection?.filters.map((f) => RULE_HINTS[f.field]).find(Boolean);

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
        {/* Slim back-nav + edit-rules bar. The title/item-count itself comes
            from PublicationList's own header below (via listTitle) — matching
            vault pages, which never duplicate the title above PublicationList
            either — so this bar stays a single line with no leftover gap. */}
        <div className="flex items-center justify-between px-4 lg:px-8 py-2 border-b border-border shrink-0">
          <div className="flex items-center gap-1">
            <MobileMenuButton onClick={() => setIsMobileSidebarOpen(true)} />
            <Button variant="ghost" size="icon" onClick={() => navigate('/collections')} aria-label="Back to collections">
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div className="w-6 h-6 rounded-md flex items-center justify-center bg-gradient-to-br from-[#A855F7]/20 to-[#EC4899]/20 shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-primary" />
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => setDialogOpen(true)} className="font-mono">
            <Pencil className="w-4 h-4 mr-2" />
            edit_rules
          </Button>
        </div>

        {!loading && collection?.description && (
          <div className="px-4 lg:px-8 py-3 border-b border-border">
            <p className="text-sm text-foreground/80">{collection.description}</p>
          </div>
        )}

        {loading && <PageLoader message="loading_collection" />}

        {!loading && collection && collectionCount === 0 && (
          <div className="text-center py-16 text-muted-foreground font-mono">
            <p>// no_papers_match_this_collections_rules</p>
            {emptyRuleHint && <p className="text-sm mt-1">{emptyRuleHint}</p>}
          </div>
        )}

        {!loading && collection && collectionCount !== 0 && (
          <PublicationList
            publications={paged.papers}
            paged={paged.source}
            isLoadingPublications={!paged.loaded}
            tags={tags}
            vaults={vaults}
            publicationTagsMap={paged.tagsMap}
            publicationVaultsMap={paged.vaultsMap}
            relationsCountMap={{}}
            selectedVault={null}
            listTitle={collection?.name}
            sharedPublications={sharedPublications}
            dragDisabled
            onExportBibtex={handleExportBibtex}
            onDiscoverRelated={ownedVaults.length > 0 ? (pubs) => {
              setAugmentSeedPublications(pubs);
              setTargetVaultId(null);
              setIsVaultPickerOpen(true);
            } : undefined}
            onDiscoverByTopic={ownedVaults.length > 0 ? () => {
              setAugmentSeedPublications([]);
              setTargetVaultId(null);
              setIsVaultPickerOpen(true);
            } : undefined}
            onMobileMenuOpen={() => setIsMobileSidebarOpen(true)}
          />
        )}

        <Dialog open={isVaultPickerOpen} onOpenChange={setIsVaultPickerOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="font-mono">discover_related_papers</DialogTitle>
            </DialogHeader>
            <p className="text-xs text-muted-foreground/60 font-mono">// a_smart_collection_has_no_papers_of_its_own</p>
            <p className="text-sm text-muted-foreground">pick a vault to add anything you find to.</p>
            <Select value={targetVaultId ?? undefined} onValueChange={setTargetVaultId}>
              <SelectTrigger className="font-mono text-sm">
                <SelectValue placeholder="choose_a_vault..." />
              </SelectTrigger>
              <SelectContent>
                {ownedVaults.map((v) => (
                  <SelectItem key={v.id} value={v.id} className="font-mono text-sm">
                    {v.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setIsVaultPickerOpen(false)} className="font-mono">
                cancel
              </Button>
              <Button
                variant="glow"
                disabled={!targetVaultId}
                onClick={() => {
                  setIsVaultPickerOpen(false);
                  setIsAugmentDialogOpen(true);
                }}
                className="font-mono"
              >
                continue
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <VaultAugmentDialog
          open={isAugmentDialogOpen}
          onOpenChange={setIsAugmentDialogOpen}
          publications={augmentSeedPublications}
          vaultPublications={targetVaultPublications}
          onAddPaper={handleAddSSPaper}
        />

        {collection && (
          <SmartCollectionDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            editingCollection={collection}
            tags={tags}
            vaults={vaults}
            onSave={async (input) => {
              const result = await updateCollection(collection.id, input);
              if (!result) throw new Error('Failed to save smart collection');
            }}
          />
        )}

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
      </main>
    </div>
  );
}
