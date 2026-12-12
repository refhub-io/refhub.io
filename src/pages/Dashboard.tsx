import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { supabase } from '@/integrations/supabase/client';
import { Publication, Vault, Tag, PublicationTag } from '@/types/database';
import { DndContext, DragOverlay } from '@dnd-kit/core';
import { snapCenterToCursor } from '@dnd-kit/modifiers';
import { useVaultDragAndDrop } from '@/hooks/useVaultDragAndDrop';
import { VaultDragOverlayContent } from '@/components/dnd/VaultDragOverlayContent';
import { Sidebar } from '@/components/layout/Sidebar';
import { PublicationList } from '@/components/publications/PublicationList';
import { PublicationDialog } from '@/components/publications/PublicationDialog';
import { PublicationViewDialog } from '@/components/publications/PublicationViewDialog';
import { findSharedPublications } from '@/lib/sharedPublications';
import { AddImportDialog } from '@/components/publications/AddImportDialog';
import { DuplicateCheckDialog } from '@/components/publications/DuplicateCheckDialog';
import { VaultDialog } from '@/components/vaults/VaultDialog';
import { CollectionAnalytics } from '@/components/publications/CollectionAnalytics';
import { ProfileDialog } from '@/components/profile/ProfileDialog';
import { ExportDialog } from '@/components/publications/ExportDialog';
import { PageLoadingShell } from '@/components/layout/PageLoadingShell';
import { useBibtexExport } from '@/hooks/useBibtexExport';
import { useTagActions } from '@/hooks/useTagActions';
import { useVaultLifecycle } from '@/hooks/useVaultLifecycle';
import { useLibraryScope } from '@/hooks/useLibraryScope';
import { useInvalidateVaults } from '@/hooks/useVaults';
import { useQueryClient } from '@tanstack/react-query';
import { useSavePublication, type PaperWriter } from '@/hooks/useSavePublication';
import { findPaperRow, replacePaperTags, type PaperRow } from '@/lib/paperRows';
import { usePaperActions } from '@/hooks/usePaperActions';
import { usePublicationSync } from '@/hooks/usePublicationSync';
import { clearPageCache } from '@/lib/pageCache';
import * as paperWrites from '@/lib/paperWrites';
import { updatePublicationReadingState } from '@/lib/publicationReadingState';
import { usePagedLibrary } from '@/hooks/usePagedLibrary';
import { fetchCopyLinks, fetchWholeLibrary, type WholeLibrary } from '@/lib/libraryPaging';
import { persistedVaultQuery } from '@/lib/vaultPaging';
import { handleError } from '@/lib/toast';
import { syncDrivePdfAsset } from '@/lib/pdfAssets';
import { PublicationSyncDialog } from '@/components/publications/PublicationSyncDialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { DeletePapersDialog } from '@/components/publications/DeletePapersDialog';
import { deletionVaults, placePapers, planDeletion, type PaperPlacement } from '@/lib/paperDeletion';
import { showToast } from '@/lib/toast';

// Cache structure for Dashboard data
export default function Dashboard() {
  const { user, loading: authLoading } = useAuth();
  const { profile, refetch: refetchProfile } = useProfile();
  const navigate = useNavigate();

  // "All papers" a page at a time (#295): search, filters and sort run on the server.
  const [initialQuery] = useState(persistedVaultQuery);
  const paged = usePagedLibrary(user?.id ?? null, initialQuery);
  const publications = paged.papers;
  // The vaults, their roles and the tags in scope, from the same cached queries as every other page
  // (#236): kept in IndexedDB, so a return visit shows them without fetching, and refreshed by the
  // vault actions (useVaultLifecycle). The page loader shows until they're in; the papers then
  // load in the list, under its own loader.
  const scope = useLibraryScope();
  const { ownedVaults: vaults, sharedVaults, sharedVaultRoles, tags } = scope;
  const showLoader = scope.loading;
  const queryClient = useQueryClient();
  const invalidateVaults = useInvalidateVaults();
  useEffect(() => {
    if (scope.error) handleError(scope.error, 'loading your vaults');
  }, [scope.error]);
  const { isOpen: isExportDialogOpen, setIsOpen: setIsExportDialogOpen, publications: exportPublications, openExport: handleExportBibtex } = useBibtexExport();

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [isPublicationDialogOpen, setIsPublicationDialogOpen] = useState(false);
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [isDupeCheckOpen, setIsDupeCheckOpen] = useState(false);
  const [editingPublication, setEditingPublication] = useState<Publication | null>(null);
  // A paper from a vault shared with the user opens read-only first: see sharedPublications.
  const [viewingPublication, setViewingPublication] = useState<Publication | null>(null);

  const [isVaultDialogOpen, setIsVaultDialogOpen] = useState(false);
  const [editingVault, setEditingVault] = useState<Vault | null>(null);
  const [initialRequestId, setInitialRequestId] = useState<string | null>(null);
  const [isGraphOpen, setIsGraphOpen] = useState(false);
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);

  const [searchParams] = useSearchParams();

  const [deleteConfirmation, setDeleteConfirmation] = useState<Publication | null>(null);
  const [bulkDeleteConfirmation, setBulkDeleteConfirmation] = useState<Publication[]>([]);
  const [deleteVaultConfirmation, setDeleteVaultConfirmation] = useState<Vault | null>(null);
  const [deleteVaultNameInput, setDeleteVaultNameInput] = useState('');
  const [archiveVaultConfirmation, setArchiveVaultConfirmation] = useState<Vault | null>(null);
  const [archiveVaultNameInput, setArchiveVaultNameInput] = useState('');
  const pdfAssetsMap = paged.pdfAssetsMap;
  const pdfAssetsLoading = !paged.loaded;

  // Each loaded entry's vaults, tags and relation count, as its page brought them.
  const publicationVaultsMap = paged.vaultsMap;
  const publicationTagsMap = paged.tagsMap;
  const relationsCountMap = paged.relationCounts;

  const [library, setLibrary] = useState<WholeLibrary | null>(null);
  const libraryRef = useRef<Promise<WholeLibrary | null> | null>(null);
  const ensureLibrary = useCallback((): Promise<WholeLibrary | null> => {
    if (libraryRef.current) return libraryRef.current;
    // The whole library, for what needs every paper (analytics, finding duplicates): read from the
    // "all papers" pages when one of those opens, not with the page (#295).
    const promise = fetchWholeLibrary(supabase).then((loaded) => {
      if (libraryRef.current === promise) setLibrary(loaded);
      return loaded;
    }, (err) => {
      libraryRef.current = null;
      handleError(err, 'loading your library');
      return null;
    });
    libraryRef.current = promise;
    return promise;
  }, []);
  // After a change to the papers, the next use loads the library again.
  const invalidateLibrary = useCallback(() => {
    libraryRef.current = null;
    setLibrary(null);
  }, []);
  /** After changes made elsewhere: the first page again, and the whole library on its next use. */
  const refreshPapers = useCallback(() => {
    invalidateLibrary();
    clearPageCache('dashboard');
    void paged.refresh();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalidateLibrary, paged.refresh]);

  // Papers from vaults shared with the user. They get a cue in the list, open read-only (with an
  // edit button for an editor), and can't be deleted from here: they'd be deleted from the vault
  // someone shared, which belongs to them.
  const sharedPublications = useMemo(
    () => findSharedPublications(publications, publicationVaultsMap, {
      userId: user?.id,
      vaults: vaults.concat(sharedVaults),
      sharedVaultRoles,
    }),
    [publications, publicationVaultsMap, user?.id, vaults, sharedVaults, sharedVaultRoles],
  );

  const openPublicationForEditing = (pub: Publication) => {
    setViewingPublication(null);
    setEditingPublication(pub);
    setIsPublicationDialogOpen(true);
  };

  const sharedPaperNotDeleted = (pubs: Publication[]) => {
    const vaultNames = [...new Set(pubs.flatMap((pub) => sharedPublications[pub.id]?.vaultNames ?? []))];
    showToast({
      title: pubs.length === 1 ? 'Shared paper not deleted' : `${pubs.length} shared papers not deleted`,
      description: `${pubs.length === 1 ? "It's" : "They're"} in ${vaultNames.join(', ') || 'a vault'} shared with you. Remove ${pubs.length === 1 ? 'it' : 'them'} from that vault instead.`,
      source: null,
    });
  };

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/'); // Redirect to root page instead of auth page
    }
  }, [user, authLoading, navigate]);

  /** The vaults and tags again, after a change made elsewhere (a vault's settings, a merge). */
  const fetchData = useCallback(async () => {
    await Promise.all([invalidateVaults(), queryClient.invalidateQueries({ queryKey: ['library-tags'] })]);
  }, [invalidateVaults, queryClient]);

  // Open vault settings if URL contains openVault param (e.g., from a notification)
  useEffect(() => {
    const openVaultId = searchParams.get('openVault');
    const requestId = searchParams.get('request');
    if (openVaultId && vaults.length > 0) {
      const found = vaults.find((v) => v.id === openVaultId);
      if (found) {
        setEditingVault(found);
        setInitialRequestId(requestId);
        setIsVaultDialogOpen(true);
        // Clean up URL to remove params
        navigate('/dashboard', { replace: true });
      }
    }
  }, [searchParams, vaults, navigate]);

  // Open the create-vault dialog immediately if URL contains createVault param
  // (e.g. "new vault" clicked from a page other than the dashboard, which
  // can't open this dialog locally since it doesn't own this dialog's state).
  useEffect(() => {
    if (searchParams.get('createVault')) {
      setEditingVault(null);
      setIsVaultDialogOpen(true);
      navigate('/dashboard', { replace: true });
    }
  }, [searchParams, navigate]);

  const refetchVaults = () => { void invalidateVaults(); };

  // The publicationTagsMap and relationsCountMap are now created inside the fetchData function
  // to ensure proper access to all required data and avoid duplication issues
  // These will be passed to the PublicationList component via state

  // The paper dialog writes whichever row the paper is listed under: its library record, or a vault
  // copy (a paper whose library record the user can't read, or that has none). Each write also
  // syncs the paper's other copies, in one transaction (#260).
  const paperRowsRef = useRef(new Map<string, PaperRow>());
  const paperRowOf = useCallback(async (id: string) => {
    const known = paperRowsRef.current.get(id);
    if (known) return known;
    const row = await findPaperRow(supabase, id);
    paperRowsRef.current.set(id, row);
    return row;
  }, []);
  const paperWriter = useMemo<PaperWriter>(() => ({
    fields: async (pub, data) => {
      paperRowsRef.current.delete(pub.id);
      const row = await paperRowOf(pub.id);
      const saved = row.vaultCopy
        ? await paperWrites.updateVaultPublication(supabase, pub.id, { ...data, updated_at: new Date().toISOString(), updated_by: user?.id })
        : await paperWrites.updatePublication(supabase, pub.id, data);
      paged.patchPaper(pub.id, saved as Partial<Publication>);
      return saved as Partial<Publication>;
    },
    tags: async (pub, tagIds) => {
      const row = await paperRowOf(pub.id);
      await replacePaperTags(supabase, { id: pub.id, vaultCopy: row.vaultCopy }, tagIds);
      paged.setPaperTags(pub.id, tagIds);
      invalidateLibrary();
    },
    // Fans out to the library record and every copy of the paper, like bibliographic fields.
    pdf: async (pub, url) => {
      if (!user) throw new Error('Sign in to save a Drive PDF link.');
      const row = await paperRowOf(pub.id);
      await syncDrivePdfAsset(supabase, {
        userId: user.id,
        publicationId: row.vaultCopy ? row.originalId : pub.id,
        storedPdfUrl: url,
        originVaultPublicationId: row.vaultCopy ? pub.id : null,
      });
      paged.setPaperPdf(pub.id, url);
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [user, paperRowOf, paged.patchPaper, paged.setPaperTags, paged.setPaperPdf, invalidateLibrary]);

  const handleSavePublication = useSavePublication({
    userId: user?.id,
    editingPublication,
    setEditingPublication,
    pdfUrlOf: (pub) => pdfAssetsMap[pub.id],
    write: paperWriter,
  });

  const paperActions = usePaperActions({ userId: user?.id, publications, onAddedToVaults: refreshPapers });

  // The new library rows show at once; a failed vault copy still throws to the import dialog.
  const handleBulkImport = (publicationsToImport: Partial<Publication>[], targetVaultId?: string | null) => (
    paperActions.importPapers(publicationsToImport, targetVaultId, {
      onInserted: () => refreshPapers(),
    })
  );
  const handleAddToVaults = paperActions.addToVaults;

  const vaultDnd = useVaultDragAndDrop({
    userId: user?.id ?? null,
    ownedVaults: vaults,
    sharedVaults,
    sharedVaultRoles,
    onAddPublicationsToVault: paperActions.addPapersToVault,
  });

  // A paper whose canonical record the user can't read is listed under a vault copy's id, so
  // write whichever row the id names, as saving a paper does. Each write also syncs the paper's
  // other copies, in one transaction (#260).
  const writeSyncPatch = useCallback(async (publicationId: string, patch: Partial<Publication>) => {
    const { data: vaultCopy, error: lookupError } = await supabase
      .from('vault_publications')
      .select('id')
      .eq('id', publicationId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (vaultCopy) {
      await paperWrites.updateVaultPublication(supabase, publicationId, patch);
    } else {
      await paperWrites.updatePublication(supabase, publicationId, patch);
    }
  }, []);
  const afterSyncApplied = useCallback(async (publicationId: string, patch: Partial<Publication>) => {
    // Keep the edit dialog form in sync with the applied changes
    setEditingPublication(prev => (prev?.id === publicationId ? { ...prev, ...patch } as Publication : prev));
    paged.patchPaper(publicationId, patch);
    invalidateLibrary();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paged.patchPaper, invalidateLibrary]);
  const {
    syncDiffCounts,
    syncLoadingIds,
    syncCooldowns,
    checkSync: handleCheckPublicationSync,
    dialogProps: syncDialogProps,
  } = usePublicationSync({ writePatch: writeSyncPatch, onApplied: afterSyncApplied });

  const handleUpdateReadingState = useCallback(async (
    pub: Publication,
    patch: Partial<Pick<Publication, 'reading_state' | 'important'>>,
  ) => {
    paged.patchPaper(pub.id, patch);

    const { error } = await updatePublicationReadingState(supabase, pub.id, patch);

    if (error) {
      paged.patchPaper(pub.id, { reading_state: pub.reading_state, important: pub.important });
      showToast({
        title: 'error_updating_paper',
        description: error.message,
        severity: 'error',
        source: null,
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paged.patchPaper]);

  // Analytics and finding duplicates need every paper. (The add dialog's duplicate check asks
  // the server for candidates instead.)
  useEffect(() => {
    if (isGraphOpen || isDupeCheckOpen) void ensureLibrary();
  }, [isGraphOpen, isDupeCheckOpen, ensureLibrary]);

  // The export's tag links, from the loaded entries' tags.
  const exportTagLinks = useMemo<PublicationTag[]>(
    () => Object.entries(publicationTagsMap).flatMap(([publicationId, tagIds]) => tagIds.map((tagId) => ({
      id: `${publicationId}:${tagId}`, publication_id: publicationId, vault_publication_id: null, tag_id: tagId,
    }))),
    [publicationTagsMap],
  );

  // Deleting from "all papers" (#338): from every vault the papers are in, unless some are unchecked.
  const pendingDelete = useMemo(
    () => (deleteConfirmation ? [deleteConfirmation] : bulkDeleteConfirmation),
    [deleteConfirmation, bulkDeleteConfirmation],
  );
  // Where the papers are: their copies, and the vault each is in, read when the dialog opens.
  const [pendingPlacements, setPendingPlacements] = useState<PaperPlacement[] | null>(null);
  const placementSourceRef = useRef({ papers: publications, copiesMap: paged.copiesMap });
  placementSourceRef.current = { papers: publications, copiesMap: paged.copiesMap };
  useEffect(() => {
    setPendingPlacements(null);
    if (pendingDelete.length === 0) return;
    let cancelled = false;
    const { papers, copiesMap } = placementSourceRef.current;
    const copyIds = [...new Set(pendingDelete.flatMap((pub) => copiesMap[pub.id] ?? []))];
    fetchCopyLinks(supabase, copyIds).then((links) => {
      if (!cancelled) setPendingPlacements(placePapers(pendingDelete, papers, links));
    }, (err) => {
      if (cancelled) return;
      handleError(err, 'finding the papers\' vaults');
      setDeleteConfirmation(null);
      setBulkDeleteConfirmation([]);
    });
    return () => { cancelled = true; };
  }, [pendingDelete]);
  const pendingDeleteVaults = useMemo(
    () => (user && pendingPlacements ? deletionVaults(pendingPlacements, { userId: user.id, vaults: vaults.concat(sharedVaults), sharedVaultRoles }) : []),
    [pendingPlacements, user, vaults, sharedVaults, sharedVaultRoles],
  );

  const handleConfirmDelete = async (chosenVaultIds: Set<string>) => {
    const deletable = new Set(pendingDeleteVaults.filter((v) => v.canDelete).map((v) => v.vault.id));
    const placements = pendingPlacements ?? [];
    const plan = planDeletion(placements, chosenVaultIds, deletable);
    setDeleteConfirmation(null);
    setBulkDeleteConfirmation([]);
    const { removedEntryIds, deletedCopyIds, failed } = await paperActions.deletePlanned(plan, placements);
    if (removedEntryIds.length > 0 || deletedCopyIds.length > 0) {
      paged.removeEntries(removedEntryIds);
      invalidateLibrary();
      clearPageCache('dashboard');
    }
    // A paper that lost some of its copies but stays shows different vaults and tags: reload.
    const keptButChanged = placements.some((place) => !removedEntryIds.includes(place.entryId)
      && place.copies.some((copy) => deletedCopyIds.includes(copy.copyId)));
    if (failed || keptButChanged) refreshPapers();
  };

  const { createVault, updateVault, archiveVault, deleteVault } = useVaultLifecycle();

  const handleDeleteVault = async () => {
    if (!deleteVaultConfirmation) return;
    const vault = deleteVaultConfirmation;
    const result = await deleteVault(vault);
    if (result === 'deleted') {
      setIsVaultDialogOpen(false);
    }
    setDeleteVaultConfirmation(null);
    setDeleteVaultNameInput('');
  };

  const handleArchiveVault = async () => {
    if (!archiveVaultConfirmation) return;
    const archived = await archiveVault(archiveVaultConfirmation);
    if (!archived) return;
    setArchiveVaultConfirmation(null);
    setArchiveVaultNameInput('');
    setIsVaultDialogOpen(false);
  };

  // New personal tags, into the cached tag list at once, for the dialog's tag picker. Realtime may
  // have added the tag already. (The vault actions refresh the vault list themselves.)
  const addCreatedTag = useCallback((tag: Tag) => {
    queryClient.setQueriesData<Tag[]>({ queryKey: ['library-tags'] }, (prev) =>
      (prev && !prev.some((t) => t.id === tag.id) ? [...prev, tag].sort((a, b) => a.name.localeCompare(b.name)) : prev));
  }, [queryClient]);
  const { createTag: handleCreateTag } = useTagActions({ userId: user?.id, vaultId: null, tags, onCreated: addCreatedTag });

  // Throws on failure, after a toast, so VaultDialog stays open.
  const handleSaveVault = async (data: Partial<Vault>) => {
    if (editingVault) {
      const updated = await updateVault(editingVault.id, data);
      setEditingVault(updated);
      return updated;
    }
    const created = await createVault(data);
    setEditingVault(null);
    navigate(`/vault/${created.id}`);
    return created;
  };

  // Only show full loading screen on auth loading, not on data loading
  // Show loader for minimum time on first load with phase progress
  if (authLoading || showLoader) {
    return <PageLoadingShell message="loading_library" />;
  }

  return (
    <DndContext
      sensors={vaultDnd.sensors}
      onDragStart={vaultDnd.handleDragStart}
      onDragEnd={vaultDnd.handleDragEnd}
      onDragCancel={vaultDnd.handleDragCancel}
    >
    <div className="min-h-screen bg-background flex">
      <Sidebar
        vaults={vaultDnd.orderedOwnedVaults}
        sharedVaults={vaultDnd.orderedSharedVaults}
        droppableVaultIds={vaultDnd.droppableVaultIds}
        isDraggingPublication={vaultDnd.activeDrag?.type === 'publication'}
        selectedVaultId={null}
        onSelectVault={() => {}}
        onCreateVault={() => {
          setEditingVault(null);
          setIsVaultDialogOpen(true);
        }}
        onEditVault={(vault) => {
          setEditingVault(vault);
          setIsVaultDialogOpen(true);
        }}
        isMobileOpen={isMobileSidebarOpen}
        onMobileClose={() => setIsMobileSidebarOpen(false)}
        profile={profile}
        onEditProfile={() => setIsProfileDialogOpen(true)}
      />

      <div className="flex-1 lg:pl-72 min-w-0 flex flex-col min-h-screen">
        <PublicationList
        publications={publications}
        paged={paged.source}
        isLoadingPublications={!paged.loaded}
        tags={tags}
        vaults={vaults.concat(sharedVaults)}
        publicationTagsMap={publicationTagsMap}
        publicationVaultsMap={publicationVaultsMap}
        relationsCountMap={relationsCountMap}
        selectedVault={null}
        onAddPublication={() => setIsImportDialogOpen(true)}
        onFindDuplicates={() => setIsDupeCheckOpen(true)}
        onEditPublication={(pub) => {
          if (sharedPublications[pub.id]) setViewingPublication(pub);
          else openPublicationForEditing(pub);
        }}
        onDeletePublication={(pub) => {
          if (sharedPublications[pub.id]) sharedPaperNotDeleted([pub]);
          else setDeleteConfirmation(pub);
        }}
        onDeletePublications={(pubs) => {
          const shared = pubs.filter((pub) => sharedPublications[pub.id]);
          const deletable = pubs.filter((pub) => !sharedPublications[pub.id]);
          if (shared.length > 0) sharedPaperNotDeleted(shared);
          if (deletable.length === 1) setDeleteConfirmation(deletable[0]);
          else if (deletable.length > 1) setBulkDeleteConfirmation(deletable);
        }}
        sharedPublications={sharedPublications}
        onExportBibtex={handleExportBibtex}
        onMobileMenuOpen={() => setIsMobileSidebarOpen(true)}
        onOpenGraph={() => setIsGraphOpen(true)}
        onEditVault={(vault) => {
          setEditingVault(vault);
          setIsVaultDialogOpen(true);
        }}
        onVaultUpdate={refetchVaults}
        driveUrlsMap={pdfAssetsMap}
        driveLoading={pdfAssetsLoading}
        syncDiffCounts={syncDiffCounts}
        syncLoadingIds={syncLoadingIds}
        syncCooldowns={syncCooldowns}
        onCheckPublicationSync={handleCheckPublicationSync}
        onUpdateReadingState={handleUpdateReadingState}
      />
      </div>

      <PublicationViewDialog
        open={!!viewingPublication}
        onOpenChange={(open) => {
          if (!open) setViewingPublication(null);
        }}
        publication={viewingPublication}
        tags={viewingPublication ? tags.filter((tag) => (publicationTagsMap[viewingPublication.id] || []).includes(tag.id)) : []}
        allTags={tags}
        onEdit={viewingPublication && sharedPublications[viewingPublication.id]?.canEdit ? openPublicationForEditing : undefined}
        onExport={(pub) => handleExportBibtex([pub])}
        driveUrl={viewingPublication ? (pdfAssetsMap[viewingPublication.id] ?? null) : null}
        driveLoading={pdfAssetsLoading}
      />

      <PublicationDialog
        open={isPublicationDialogOpen}
        onOpenChange={(open) => {
          setIsPublicationDialogOpen(open);
          if (!open) {
            // Its relations may have changed in the dialog.
            if (editingPublication) void paged.refreshRelationCount(editingPublication.id);
            setEditingPublication(null);
          }
        }}
        publication={editingPublication}
        vaults={vaults}
        tags={tags}
        publicationTags={editingPublication ? publicationTagsMap[editingPublication.id] || [] : []}
        publicationVaults={editingPublication ? publicationVaultsMap[editingPublication.id] || [] : []}
        onSave={handleSavePublication}
        driveUploadContext="publication"
        driveUrl={editingPublication ? (pdfAssetsMap[editingPublication.id] ?? null) : null}
        onCreateTag={handleCreateTag}
        onAddToVaults={handleAddToVaults}
        onCheckSync={handleCheckPublicationSync}
        syncLoading={editingPublication ? syncLoadingIds.has(editingPublication.id) : false}
        syncCooldownSeconds={editingPublication ? syncCooldowns[editingPublication.id] || 0 : 0}
      />

      <PublicationSyncDialog {...syncDialogProps} />

      <AddImportDialog
        open={isImportDialogOpen}
        onOpenChange={setIsImportDialogOpen}
        vaults={vaults}
        currentVaultId={null}
        onImport={handleBulkImport}
        onAddToVaults={handleAddToVaults}
      />

      <DuplicateCheckDialog
        open={isDupeCheckOpen && library != null}
        onOpenChange={setIsDupeCheckOpen}
        publications={library?.publications ?? []}
        vaults={vaults.concat(sharedVaults)}
        vaultCopies={library?.links ?? []}
        onMergeComplete={refreshPapers}
      />

      <VaultDialog
        open={isVaultDialogOpen}
        onOpenChange={(open) => {
          setIsVaultDialogOpen(open);
          if (!open) setInitialRequestId(null);
        }}
        vault={editingVault}
        initialRequestId={initialRequestId || undefined}
        onSave={handleSaveVault}
        onUpdate={() => { void fetchData(); refreshPapers(); }}
        onDelete={(vault) => {
          setDeleteVaultConfirmation(vault);
          setIsVaultDialogOpen(false);
        }}
        onArchive={editingVault?.user_id === user?.id ? (vault) => {
          setArchiveVaultConfirmation(vault);
          setIsVaultDialogOpen(false);
        } : undefined}
      />

      <ProfileDialog
        open={isProfileDialogOpen}
        onOpenChange={(open) => {
          setIsProfileDialogOpen(open);
          if (!open) refetchProfile();
        }}
      />

      <CollectionAnalytics
        open={isGraphOpen && library != null}
        onOpenChange={setIsGraphOpen}
        publications={library?.publications ?? []}
        relations={library?.relations ?? []}
        tags={tags}
        publicationTags={library?.publicationTags ?? []}
        onSelectPublication={(pub) => {
          if (sharedPublications[pub.id]) setViewingPublication(pub);
          else openPublicationForEditing(pub);
        }}
      />

      <ExportDialog
        open={isExportDialogOpen}
        onOpenChange={setIsExportDialogOpen}
        publications={exportPublications}
        vaultName={undefined}
        tags={tags}
        publicationTags={exportTagLinks}
      />

      <DeletePapersDialog
        open={pendingDelete.length > 0 && pendingPlacements != null}
        onOpenChange={(open) => { if (!open) { setDeleteConfirmation(null); setBulkDeleteConfirmation([]); } }}
        papers={pendingDelete}
        vaults={pendingDeleteVaults}
        onConfirm={handleConfirmDelete}
      />

      <AlertDialog open={!!deleteVaultConfirmation} onOpenChange={(open) => { if (!open) { setDeleteVaultConfirmation(null); setDeleteVaultNameInput(''); } }}>
        <AlertDialogContent className="border-2 bg-card/95 backdrop-blur-xl">
          <AlertDialogHeader className="overflow-visible">
            <AlertDialogTitle className="text-xl font-bold text-destructive">delete vault?</AlertDialogTitle>
          </AlertDialogHeader>
          <div className="px-6 pb-4">
            <div className="text-sm space-y-3">
              <p className="text-foreground">
                Delete <span className="font-bold text-destructive">"{deleteVaultConfirmation?.name}"</span> permanently.
              </p>
              <p className="text-muted-foreground">
                This removes:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-1 ml-2">
                <li>all annotated publications in this vault</li>
                <li>all tags and relationships</li>
                <li>all shares, access requests, and collaborator permissions</li>
                <li>all vault settings and metadata</li>
              </ul>
              <p className="text-muted-foreground">
                Original papers remain in your all_papers collection.
              </p>
              <p className="text-destructive font-bold mt-3">
                This action cannot be undone.
              </p>
              <div className="space-y-1 pt-1">
                <p className="text-muted-foreground">
                  Type the vault name to confirm.
                </p>
                <input
                  type="text"
                  value={deleteVaultNameInput}
                  onChange={(e) => setDeleteVaultNameInput(e.target.value)}
                  placeholder={deleteVaultConfirmation?.name ?? ''}
                  className="h-10 w-full rounded-md border border-destructive/50 bg-background px-3 py-2 text-sm font-mono outline-none overflow-hidden transition-colors placeholder:text-muted-foreground/50 hover:border-destructive/50 focus:border-destructive focus:ring-2 focus:ring-destructive/20 focus:ring-offset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/20 focus-visible:ring-offset-0"
                />
              </div>
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel className="font-mono">cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteVault}
              disabled={deleteVaultNameInput !== deleteVaultConfirmation?.name}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-mono disabled:opacity-40"
            >
              delete vault
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!archiveVaultConfirmation} onOpenChange={(open) => { if (!open) { setArchiveVaultConfirmation(null); setArchiveVaultNameInput(''); } }}>
        <AlertDialogContent className="border-2 bg-card/95 backdrop-blur-xl">
          <AlertDialogHeader className="overflow-visible">
            <AlertDialogTitle className="text-xl font-bold">archive vault?</AlertDialogTitle>
          </AlertDialogHeader>
          <div className="px-6 pb-4">
            <div className="text-sm space-y-3">
              <p className="text-foreground">
                Archive <span className="font-bold">"{archiveVaultConfirmation?.name}"</span>.
              </p>
              <p className="text-muted-foreground">
                The vault and everything in it stay exactly as visible as they are now, but become permanently read-only:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-1 ml-2">
                <li>no papers can be added, removed, or edited</li>
                <li>no tags, notes, or metadata can change</li>
                <li>no collaborators can be added or removed</li>
              </ul>
              <p className="font-bold mt-3">
                This cannot be undone. There is no way to unarchive a vault.
              </p>
              <div className="space-y-1 pt-1">
                <p className="text-muted-foreground">
                  Type the vault name to confirm.
                </p>
                <input
                  type="text"
                  value={archiveVaultNameInput}
                  onChange={(e) => setArchiveVaultNameInput(e.target.value)}
                  placeholder={archiveVaultConfirmation?.name ?? ''}
                  className="h-10 w-full rounded-md border border-destructive/50 bg-background px-3 py-2 text-sm font-mono outline-none overflow-hidden transition-colors placeholder:text-muted-foreground/50 hover:border-destructive/50 focus:border-destructive focus:ring-2 focus:ring-destructive/20 focus:ring-offset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/20 focus-visible:ring-offset-0"
                />
              </div>
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel className="font-mono">cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleArchiveVault}
              disabled={archiveVaultNameInput !== archiveVaultConfirmation?.name}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-mono disabled:opacity-40"
            >
              archive_vault
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DragOverlay modifiers={[snapCenterToCursor]} style={{ width: 'fit-content' }}>
        <VaultDragOverlayContent activeDrag={vaultDnd.activeDrag} />
      </DragOverlay>
    </div>
    </DndContext>
  );
}
