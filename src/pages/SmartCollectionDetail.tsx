import { NotFoundMessage } from '@/components/layout/NotFoundMessage';
import { useState, useMemo, useEffect } from 'react';
import { PageLoader } from '@/components/ui/loading';
import { useNavigate, useParams } from 'react-router-dom';
import { MobileMenuButton } from '@/components/layout/MobileMenuButton';
import { useAppShell } from '@/components/layout/appShellContext';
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
import { useLibraryScope } from '@/hooks/useLibraryScope';
import { usePagedLibrary } from '@/hooks/usePagedLibrary';
import { useLibraryFilterCounts } from '@/hooks/useLibraryFilterCounts';
import { fetchAllVaultPapers, persistedVaultQuery } from '@/lib/vaultPaging';
import { findSharedPublications } from '@/lib/sharedPublications';
import { handleError } from '@/lib/toast';
import { useSmartCollections } from '@/hooks/useSmartCollections';
import { supabase } from '@/integrations/supabase/client';
import { PublicationList } from '@/components/publications/PublicationList';
import { SmartCollectionDialog } from '@/components/collections/SmartCollectionDialog';
import { CascadeExpansionDialog, type AddPaperData } from '@/components/publications/CascadeExpansionDialog';
import { addVaultPaperWithCitations } from '@/lib/paperWrites';
import { exportMultipleToBibtex, downloadBibtex } from '@/lib/bibtex';
import type { Publication } from '@/types/database';
import { showToast } from '@/lib/toast';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';

const RULE_HINTS: Record<string, string> = {
  year: 'try loosening the year range',
  tags: 'try removing a tag rule',
  vault: 'try removing the vault rule',
  reading_state: 'try removing the reading-state rule',
};

export default function SmartCollectionDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { openMobileMenu } = useAppShell();
  const { ownedVaults, vaults, tags, sharedVaultRoles } = useLibraryScope();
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

  // A smart collection has no membership to add newly-discovered papers into
  // (it's filter rules, not a container) — unlike a vault. "Discover" here
  // asks which of the user's own vaults a found paper should actually land
  // in, then runs the same Semantic Scholar dialog vault pages already use.
  const [isVaultPickerOpen, setIsVaultPickerOpen] = useState(false);
  const [expandSeedPublications, setExpandSeedPublications] = useState<Publication[]>([]);
  const [targetVaultId, setTargetVaultId] = useState<string | null>(null);
  const [isExpandDialogOpen, setIsExpandDialogOpen] = useState(false);

  const handleExportBibtex = (pubs: Publication[]) => {
    if (pubs.length === 0) return;
    downloadBibtex(exportMultipleToBibtex(pubs), `${collection?.name ?? 'smart-collection'}.bib`);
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

  // A paper found by cascading expansion goes to the chosen vault with its citation links, through
  // the same database function as on a vault page (a library record and its copy, in one call).
  const handleAddExpandedPaper = async (data: AddPaperData, citations: { cites: string[]; citedBy: string[] }) => {
    if (!user || !targetVaultId) throw new Error('Pick a vault to add papers to.');
    const { publication } = await addVaultPaperWithCitations(supabase, targetVaultId, { ...data, reading_state: 'unread' }, citations);
    showToast({ title: 'paper_added ✨' });
    void paged.refresh();
    return { id: publication.id };
  };

  if (!user) {
    return null;
  }

  const loading = collectionsLoading || (collection != null && collectionCount === null);

  if (!loading && !collection) {
    return (
      <div className="flex flex-1 items-center">
        <NotFoundMessage subject="smart collection">
          <Button onClick={() => navigate('/collections')} className="rounded-full font-mono">
            <ArrowLeft /> back
          </Button>
        </NotFoundMessage>
      </div>
    );
  }

  const emptyRuleHint = collection?.filters.map((f) => RULE_HINTS[f.field]).find(Boolean);

  return (
    <div className="flex-1 min-w-0 flex flex-col">
        {/* Slim back-nav + edit-rules bar. The title/item-count itself comes
            from PublicationList's own header below (via listTitle) — matching
            vault pages, which never duplicate the title above PublicationList
            either — so this bar stays a single line with no leftover gap. */}
        <div className="flex items-center justify-between px-4 lg:px-8 py-2 border-b border-border shrink-0">
          <div className="flex items-center gap-1">
            <MobileMenuButton onClick={openMobileMenu} />
            <Button variant="ghost" size="icon" onClick={() => navigate('/collections')} aria-label="Back to collections">
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div className="w-6 h-6 rounded-lg flex items-center justify-center border border-primary/40 bg-primary/10 text-primary shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => setDialogOpen(true)} className="font-mono">
            <Pencil className="w-4 h-4 mr-2" />
            rules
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
            <BibbiReaction mood="searching" size="md" className="mb-4" />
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
              setExpandSeedPublications(pubs);
              setTargetVaultId(null);
              setIsVaultPickerOpen(true);
            } : undefined}
            onDiscoverByTopic={ownedVaults.length > 0 ? () => {
              setExpandSeedPublications([]);
              setTargetVaultId(null);
              setIsVaultPickerOpen(true);
            } : undefined}
            onMobileMenuOpen={openMobileMenu}
          />
        )}

        <Dialog open={isVaultPickerOpen} onOpenChange={setIsVaultPickerOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="font-mono">expand_from_collection</DialogTitle>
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
                  setIsExpandDialogOpen(true);
                }}
                className="font-mono"
              >
                continue
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {isExpandDialogOpen && targetVaultId && (
          <CascadeExpansionDialog
            open
            onOpenChange={setIsExpandDialogOpen}
            vaultId={targetVaultId}
            vaultName={ownedVaults.find((v) => v.id === targetVaultId)?.name ?? ''}
            vaultPapers={targetVaultPublications}
            seedPapers={expandSeedPublications}
            relations={[]}
            initialSelection={expandSeedPublications.map((p) => p.id)}
            onAddPaper={handleAddExpandedPaper}
          />
        )}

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
    </div>
  );
}
