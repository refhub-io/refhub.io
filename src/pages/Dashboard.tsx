import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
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
import { VaultRemovalDialogs } from '@/components/vaults/VaultRemovalDialogs';
import { useLibraryScope } from '@/hooks/useLibraryScope';
import { useInvalidateVaults } from '@/hooks/useVaults';
import { useQueryClient } from '@tanstack/react-query';
import { useSavePublication } from '@/hooks/useSavePublication';
import { usePaperActions } from '@/hooks/usePaperActions';
import { usePublicationSync } from '@/hooks/usePublicationSync';
import { usePagedLibrary } from '@/hooks/usePagedLibrary';
import { useWholeLibrary } from '@/hooks/useWholeLibrary';
import { useLibraryPaperWrites } from '@/hooks/useLibraryPaperWrites';
import { useLibraryDeletion } from '@/hooks/useLibraryDeletion';
import { persistedVaultQuery } from '@/lib/vaultPaging';
import { handleError } from '@/lib/toast';
import { PublicationSyncDialog } from '@/components/publications/PublicationSyncDialog';
import { DeletePapersDialog } from '@/components/publications/DeletePapersDialog';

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

  const [deleteVaultConfirmation, setDeleteVaultConfirmation] = useState<Vault | null>(null);
  const [archiveVaultConfirmation, setArchiveVaultConfirmation] = useState<Vault | null>(null);
  const pdfAssetsMap = paged.pdfAssetsMap;
  const pdfAssetsLoading = !paged.loaded;

  // Each loaded entry's vaults, tags and relation count, as its page brought them.
  const publicationVaultsMap = paged.vaultsMap;
  const publicationTagsMap = paged.tagsMap;
  const relationsCountMap = paged.relationCounts;

  // The whole library, for analytics and finding duplicates: loaded on first use.
  const { library, ensure: ensureLibrary, invalidate: invalidateLibrary } = useWholeLibrary();
  /** After changes made elsewhere: the first page again, and the whole library on its next use. */
  const refreshPaged = paged.refresh;
  const refreshPapers = useCallback(() => {
    invalidateLibrary();
    void refreshPaged();
  }, [invalidateLibrary, refreshPaged]);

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

  // Writes to the listed papers: each to its library record or the vault copy it's listed under.
  const { paperWriter, writeSyncPatch, showSyncPatch, updateReadingState: handleUpdateReadingState } = useLibraryPaperWrites({
    userId: user?.id, papers: paged, onPapersChanged: invalidateLibrary,
  });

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

  const afterSyncApplied = useCallback(async (publicationId: string, patch: Partial<Publication>) => {
    // Keep the edit dialog form in sync with the applied changes
    setEditingPublication(prev => (prev?.id === publicationId ? { ...prev, ...patch } as Publication : prev));
    showSyncPatch(publicationId, patch);
  }, [showSyncPatch]);
  const {
    syncDiffCounts,
    syncLoadingIds,
    syncCooldowns,
    checkSync: handleCheckPublicationSync,
    dialogProps: syncDialogProps,
  } = usePublicationSync({ writePatch: writeSyncPatch, onApplied: afterSyncApplied });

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

  // Deleting from "all papers": from every vault the papers are in, unless the user unchecks some.
  const removeEntries = paged.removeEntries;
  const allVaults = useMemo(() => vaults.concat(sharedVaults), [vaults, sharedVaults]);
  const afterDeletion = useCallback((removedEntryIds: string[]) => {
    removeEntries(removedEntryIds);
    invalidateLibrary();
  }, [removeEntries, invalidateLibrary]);
  const deletion = useLibraryDeletion({
    userId: user?.id,
    vaults: allVaults,
    sharedVaultRoles,
    papers: publications,
    copiesMap: paged.copiesMap,
    sharedPublications,
    deletePlanned: paperActions.deletePlanned,
    onDeleted: afterDeletion,
    onReload: refreshPapers,
  });

  const { createVault, updateVault } = useVaultLifecycle();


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
        onDeletePublication={(pub) => deletion.ask([pub])}
        onDeletePublications={deletion.ask}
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
        open={deletion.ready}
        onOpenChange={(open) => { if (!open) deletion.cancel(); }}
        papers={deletion.pending}
        vaults={deletion.pendingVaults}
        onConfirm={deletion.confirm}
      />

      <VaultRemovalDialogs
        deleteTarget={deleteVaultConfirmation}
        onDeleteTargetChange={setDeleteVaultConfirmation}
        archiveTarget={archiveVaultConfirmation}
        onArchiveTargetChange={setArchiveVaultConfirmation}
        onDeleted={() => setIsVaultDialogOpen(false)}
        onArchived={() => setIsVaultDialogOpen(false)}
      />

      <DragOverlay modifiers={[snapCenterToCursor]} style={{ width: 'fit-content' }}>
        <VaultDragOverlayContent activeDrag={vaultDnd.activeDrag} />
      </DragOverlay>
    </div>
    </DndContext>
  );
}
