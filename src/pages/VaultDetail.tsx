import { QRCodeDialog } from '@/components/vaults/QRCodeDialog';
import { useState, useEffect, useMemo, useRef } from 'react';
import { Link, Navigate, useParams, useNavigate, useLocation } from 'react-router-dom';
import { BrandMark } from '@/components/branding/BrandMark';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useVaults, useInvalidateVaults } from '@/hooks/useVaults';
import { supabase } from '@/integrations/supabase/client';
import { Publication, Vault } from '@/types/database';
import { DndContext, DragOverlay } from '@dnd-kit/core';
import { snapCenterToCursor } from '@dnd-kit/modifiers';
import { isEditableRole } from '@/lib/vaultSidebarDnd';
import { canAskBibbi } from '@/lib/bibbiVaults';
import { useVaultDragAndDrop } from '@/hooks/useVaultDragAndDrop';
import { VaultDragOverlayContent } from '@/components/dnd/VaultDragOverlayContent';
import { formatTimeAgo } from '@/lib/utils';
import { hasVaultContentSnapshot } from '@/lib/vaultContentCache';
import { useQueryClient } from '@tanstack/react-query';
import { formatVaultPublication } from '@/lib/formatVaultPublication';
import { Sidebar } from '@/components/layout/Sidebar';
import { PublicationList } from '@/components/publications/PublicationList';
import { SyncedPaperNotice } from '@/components/publications/SyncedPaperNotice';
import { PublicationDialog } from '@/components/publications/PublicationDialog';
import { PublicationViewDialog } from '@/components/publications/PublicationViewDialog';
import { VaultAugmentDialog } from '@/components/publications/VaultAugmentDialog';
import { PublicationSyncDialog } from '@/components/publications/PublicationSyncDialog';
import { AddImportDialog } from '@/components/publications/AddImportDialog';
import { VaultDialog } from '@/components/vaults/VaultDialog';
import { VaultHealthCheckDialog } from '@/components/vaults/VaultHealthCheckDialog';
import { CollectionAnalytics } from '@/components/publications/CollectionAnalytics';
import { ProfileDialog } from '@/components/profile/ProfileDialog';
import { ExportDialog } from '@/components/publications/ExportDialog';
import { PageLoadingShell } from '@/components/layout/PageLoadingShell';
import { useBibtexExport } from '@/hooks/useBibtexExport';
import { useVaultLifecycle } from '@/hooks/useVaultLifecycle';
import { VaultRemovalDialogs } from '@/components/vaults/VaultRemovalDialogs';
import { usePaperActions } from '@/hooks/usePaperActions';
import { storeRedirectAfterLogin } from '@/lib/authRedirect';
import { useVaultAccess, hasCachedVaultAccess } from '@/hooks/useVaultAccess';
import { publicVaultRedirect } from '@/lib/publicVaultRedirect';
import { useVaultAccessRequest } from '@/hooks/useVaultAccessRequest';
import { useVaultHeaderInfo } from '@/hooks/useVaultHeaderInfo';
import { useVaultPaperHandlers } from '@/hooks/useVaultPaperHandlers';
import { VaultAccessDeniedScreen, VaultAccessErrorScreen, VaultNotFoundScreen, VaultRequestAccessScreen, VaultRequestPendingScreen } from '@/components/vaults/VaultAccessScreens';
import { useVaultFavorites } from '@/hooks/useVaultFavorites';
import { usePaperFromUrl } from '@/hooks/usePaperFromUrl';
import { useVaultFork } from '@/hooks/useVaultFork';
import { VaultContentProvider, useVaultContent, useVaultContentActions } from '@/contexts/VaultContentContext';
import { useReloadWhenAccessArrives } from '@/hooks/useReloadWhenAccessArrives';
import { getForkSourceHref, getForkSourceLabel } from '@/lib/vaultFork';
import { ForkSyncDialog } from '@/components/vaults/ForkSyncDialog';
import { Lock, Globe, Shield, Clock, Crown, Edit, Eye, Heart, GitFork, PencilLine, Stethoscope, Archive } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { showToast } from '@/lib/toast';
import { tagIdsByPaper } from '@/lib/tagIdsByPaper';

/**
 * The vault's content is only held while a vault page is open: leaving the page closes the
 * vault's live channels. Switching vaults keeps the same provider, as the route stays mounted.
 */
export default function VaultDetail() {
  const { id: vaultId } = useParams<{ id: string }>();
  return (
    <VaultContentProvider vaultId={vaultId}>
      <VaultDetailPage />
    </VaultContentProvider>
  );
}

function VaultDetailPage() {
  const { id: vaultId } = useParams<{ id: string }>();
  const location = useLocation();
  const { user, loading: authLoading } = useAuth();
  const { profile } = useProfile();
  
  // Check if we have cached data for this vault (for instant navigation)
  const queryClient = useQueryClient();
  const hasCachedVaultData = useRef(
    vaultId ? (hasCachedVaultAccess(queryClient, vaultId) && hasVaultContentSnapshot(queryClient, vaultId)) : false
  );
  const navigate = useNavigate();
  const { canView, canEdit, isOwner, isArchived, userRole, accessStatus, vault, refresh, silentRefresh } = useVaultAccess(vaultId || '');
  const { isFavorite, toggleFavorite } = useVaultFavorites();
  const { forkVault } = useVaultFork();
  const [forking, setForking] = useState(false);

  // Use the context for vault content data
  const {
    currentVault,
    publications,
    tags,
    publicationTags,
    paging,
    loadingMore,
    wholeVault,
    loading: contentLoading,
    lastActivity,
    pdfAssetsMap,
  } = useVaultContent();
  const contentActions = useVaultContentActions();
  const {
    setCurrentVaultId,
    updateCurrentVault,
    updatePdfAsset,
    refreshVaultContent,
    setQuery,
    loadMore,
    loadAll,
    setWholeVaultWanted,
    updatePublications,
  } = contentActions;
  useReloadWhenAccessArrives({ vaultId, accessStatus, accessVaultId: vault?.id, reload: refreshVaultContent });

  // Local state for UI elements
  const { ownedVaults: vaults, sharedVaults, sharedVaultRoles } = useVaults();
  const invalidateVaults = useInvalidateVaults();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const { isOpen: isExportDialogOpen, setIsOpen: setIsExportDialogOpen, publications: exportPublications, openExport: handleExportBibtex } = useBibtexExport();
  const [dataReady, setDataReady] = useState(false); // Track when actual data loading is complete

  const [isPublicationDialogOpen, setIsPublicationDialogOpen] = useState(false);
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [isAugmentDialogOpen, setIsAugmentDialogOpen] = useState(false);
  const [augmentPublications, setAugmentPublications] = useState<Publication[]>([]);
  const [editingPublication, setEditingPublication] = useState<Publication | null>(null);
  const [viewingPublication, setViewingPublication] = useState<Publication | null>(null);
  const currentlyEditingPublicationId = useRef<string | null>(null);

  const [isVaultDialogOpen, setIsVaultDialogOpen] = useState(false);
  const [editingVault, setEditingVault] = useState<Vault | null>(null);
  // Whether the vault dialog shows a vault the user owns. It can be any vault from the sidebar,
  // so this page's isOwner doesn't decide it.
  const ownsEditingVault = !!editingVault && !!user && editingVault.user_id === user.id;
  const [isGraphOpen, setIsGraphOpen] = useState(false);
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);
  const [isHealthCheckOpen, setIsHealthCheckOpen] = useState(false);

  const [deleteConfirmation, setDeleteConfirmation] = useState<Publication | null>(null);
  const [forkSyncOpen, setForkSyncOpen] = useState(false);
  const [bulkDeleteConfirmation, setBulkDeleteConfirmation] = useState<Publication[]>([]);
  const [deleteVaultConfirmation, setDeleteVaultConfirmation] = useState<Vault | null>(null);
  const [archiveVaultConfirmation, setArchiveVaultConfirmation] = useState<Vault | null>(null);

  // Sync editingPublication with publications array for realtime updates
  // This ensures the dialog shows updated notes when another client makes changes
  useEffect(() => {
    if (editingPublication && currentlyEditingPublicationId.current) {
      const updatedPub = publications.find(p => p.id === currentlyEditingPublicationId.current);
      if (updatedPub && updatedPub.updated_at !== editingPublication.updated_at) {
        // Only update if the publication was actually changed (different updated_at)
        setEditingPublication(updatedPub);
      }
    }
  }, [publications, editingPublication]);

  useEffect(() => {
    const publicationIdToEdit = (location.state as { publicationIdToEdit?: string } | null)?.publicationIdToEdit;
    if (!publicationIdToEdit || !canEdit) return;

    const open = (publicationToEdit: Publication) => {
      setEditingPublication(publicationToEdit);
      currentlyEditingPublicationId.current = publicationToEdit.id;
      setIsPublicationDialogOpen(true);
      navigate(`/vault/${vaultId}`, { replace: true });
    };
    const loaded = publications.find((publication) => publication.id === publicationIdToEdit);
    if (loaded) {
      open(loaded);
      return;
    }
    // Papers load a page at a time (#295): one further down isn't loaded yet, so fetch it.
    if (contentLoading) return;
    let cancelled = false;
    void supabase.from('vault_publications').select('*').eq('id', publicationIdToEdit).eq('vault_id', vaultId ?? '').maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data) open(formatVaultPublication(data as Parameters<typeof formatVaultPublication>[0]));
      });
    return () => { cancelled = true; };
  }, [location.state, canEdit, publications, navigate, vaultId, contentLoading]);

  // Each paper's vaults, for the vault chips and the edit dialog. A paper here is this vault's copy,
  // and the user's library mapped a copy to its own vault only, so this is this vault. Loading the
  // library for it is gone (#295): it was the last thing a vault page loaded the library for.
  const publicationVaultsMap = useMemo<Record<string, string[]>>(
    () => (vaultId ? Object.fromEntries(publications.map((pub) => [pub.id, [vaultId]])) : {}),
    [publications, vaultId],
  );

  const paperActions = usePaperActions({
    userId: user?.id,
    vaultId,
    canEdit,
    publications,
    onAddedToVaults: () => { silentRefresh(); },
  });
  const handleAddToVaults = paperActions.addToVaults;

  // Initialize and update vault content when vaultId changes
  useEffect(() => {
    if (vaultId) {
      setCurrentVaultId(vaultId);
    }
  }, [vaultId, setCurrentVaultId]);

  // The header: favorite and fork counts, the owner's name, and what this vault was forked from.
  const { favoritesCount, forkCount, owner: vaultOwner, forkInfo, adjustFavorites } = useVaultHeaderInfo(vault);

  // The user's own access request for this vault: pending, and for which role.
  const { hasPendingRequest, pendingRequestRole, requestAccess } = useVaultAccessRequest(user, vaultId, vault, refresh);
  const signInToRequest = () => {
    storeRedirectAfterLogin(`/vault/${vaultId}`);
    navigate('/auth');
  };
  const goBack = () => navigate(user ? '/dashboard' : '/');

  const publicationTagsMap = useMemo(() => tagIdsByPaper(publicationTags, publications), [publicationTags, publications]);
  // bibbi's "open paper" link: /vault/<id>?paper=<paper id> opens that paper's details.
  usePaperFromUrl({ ready: dataReady && currentVault?.id === vaultId, publications, ensureWholeVault: contentActions.ensureWholeVault, open: setViewingPublication });

  // Build relations count map (bidirectional)
  // In the copy-based model, we need to map relations to vault publication IDs
  // What needs every paper (analytics, the health check, discovery, linking papers in the edit
  // dialog) gets the whole vault, loaded when one of them opens (#295). A change drops that copy and
  // a fresh one loads; meanwhile the last one stands in, so an open dialog doesn't close mid-task.
  const needsWholeVault = isGraphOpen || isHealthCheckOpen || isAugmentDialogOpen || isPublicationDialogOpen;
  // While something here needs the whole vault, the context keeps it loaded, and loads it again
  // after a change while still showing the last copy (#265). Leaving the page stops that.
  useEffect(() => {
    setWholeVaultWanted(needsWholeVault);
  }, [needsWholeVault, setWholeVaultWanted]);
  useEffect(() => () => setWholeVaultWanted(false), [setWholeVaultWanted]);
  const wholeVaultReady = wholeVault;

  // Each loaded paper's relation count, from the server with its page (#295).
  const relationsCountMap = paging.relationCounts;

  // The list a page at a time (#295): searched, filtered and sorted on the server.
  const pagedSource = useMemo(() => ({
    total: paging.total,
    hasMore: paging.nextCursor != null,
    loadingMore,
    loadMore: () => { void loadMore(); },
    loadAll,
    onQueryChange: setQuery,
    tagCounts: paging.tagCounts,
  }), [paging.total, paging.nextCursor, paging.tagCounts, loadingMore, loadMore, loadAll, setQuery]);

  const refetchVault = async () => {
    if (!user || !vaultId) return;
    silentRefresh(); // Use silent refresh to avoid showing loading screen
    void invalidateVaults(); // Also refresh sidebar vaults to update visibility icons
  };

  // Writing papers and tags: saves, creates, imports, sync and health-check patches, removals.
  const {
    handleUpdateReadingState,
    handleSavePublication,
    handleManualCreate,
    handleAddSSPaper,
    handleApproveAugmentSuggestion,
    handleBulkImport,
    sync: {
      syncDiffCounts,
      syncLoadingIds,
      syncCooldowns,
      checkSync: handleCheckPublicationSync,
      dialogProps: syncDialogProps,
    },
    handleApplyHealthCheckDiffs,
    removePapers,
    handleCreateTag,
    handleUpdateTag,
    handleDeleteTag,
  } = useVaultPaperHandlers({
    user,
    vaultId,
    canEdit,
    editingPublication,
    setEditingPublication,
    paperActions,
    onRemoveFailed: refetchVault,
  });

  // Vaults the user can add papers to, other than this one: theirs, and shared ones they edit.
  const copyTargetVaults = useMemo(
    () => vaults.concat(sharedVaults.filter((v) => isEditableRole(sharedVaultRoles[v.id]))).filter((v) => v.id !== vaultId),
    [vaults, sharedVaults, sharedVaultRoles, vaultId],
  );

  const vaultDnd = useVaultDragAndDrop({
    userId: user?.id ?? null,
    ownedVaults: vaults,
    sharedVaults,
    sharedVaultRoles,
    onAddPublicationsToVault: paperActions.addPapersToVault,
  });

  const handleDeletePublication = async () => {
    if (!deleteConfirmation || !vaultId || !canEdit) return;
    await removePapers([deleteConfirmation]);
    setDeleteConfirmation(null);
  };

  const handleBulkDeletePublications = async () => {
    if (!bulkDeleteConfirmation.length || !vaultId || !canEdit) return;
    await removePapers(bulkDeleteConfirmation);
    setBulkDeleteConfirmation([]);
  };

  const { createVault, updateVault } = useVaultLifecycle();

  // The vault dialog can show any of the user's vaults (from the sidebar), not just this page's,
  // so what follows a delete or an archive depends on which vault it was.
  const afterVaultDeleted = (deleted: Vault) => {
    setIsVaultDialogOpen(false);
    if (deleted.id === vaultId) navigate('/dashboard');
  };
  const afterVaultArchived = (archived: Vault) => {
    if (archived.id !== vaultId) return;
    // useVaultAccess's realtime subscription refreshes this page's own `vault`/`isArchived`, but
    // `currentVault` in VaultContentContext (which QRCodeDialog and other content-area consumers
    // read) is separate state with its own fetch lifecycle: it doesn't pick up the change itself.
    updateCurrentVault(archived);
  };


  const handleFavorite = async () => {
    if (!user || !currentVault) return;

    const wasFavorited = isFavorite(currentVault.id);
    const success = await toggleFavorite(currentVault.id);
    if (success) {
      // Update count immediately
      adjustFavorites(wasFavorited ? -1 : 1);
      showToast({
        title: wasFavorited ? 'Removed from favorites' : 'Added to favorites ❤️',
      });
    }
  };

  const handleFork = async () => {
    if (!user || !currentVault) {
      showToast({
        title: 'Sign in required',
        description: 'Sign in before forking this vault. Your current view is read-only.',
        severity: 'error',
        source: null,
      });
      return;
    }

    if (forking) return; // Prevent double-clicks
    
    setForking(true);
    try {
      const newVaultId = await forkVault(currentVault);
      if (newVaultId) {
        showToast({
          title: 'Vault forked 🍴',
          description: 'Created a public fork of this vault and opened it.',
          source: null,
        });
        navigate(`/vault/${newVaultId}`);
      }
    } finally {
      setForking(false);
    }
  };

  // Throws on failure, after a toast, so VaultDialog stays open.
  const handleSaveVault = async (data: Partial<Vault>) => {
    if (editingVault) {
      // The sidebar can open any vault's settings here, not just this page's vault. The database
      // refuses a vault the user doesn't own, and updateVault says so.
      const updated = await updateVault(editingVault.id, data);
      // Keep the dialog open with the saved data
      setEditingVault(updated);
      if (updated.id === vaultId) {
        updateCurrentVault(updated);
        silentRefresh();
      }
      return updated;
    }
    const created = await createVault(data);
    navigate(`/vault/${created.id}`);
    silentRefresh();
    return created;
  };


  // State to track loading state to prevent flickering
  const [hasStartedInitialLoad, setHasStartedInitialLoad] = useState(false);
  
  // Reset loading states when vaultId changes
  useEffect(() => {
    const hasCached = vaultId ? (hasCachedVaultAccess(queryClient, vaultId) && hasVaultContentSnapshot(queryClient, vaultId)) : false;
    hasCachedVaultData.current = hasCached;
    
    if (hasCached) {
      // Skip loading animation for cached vaults
      setHasStartedInitialLoad(true);
      setDataReady(true);
    } else {
      // Reset for fresh load
      setHasStartedInitialLoad(false);
      setDataReady(false);
    }
  }, [vaultId, queryClient]);

  // Track loading state changes to prevent flickering
  useEffect(() => {
    const isLoading = accessStatus === 'loading' || authLoading || contentLoading;

    if (!hasStartedInitialLoad && (accessStatus === 'loading' || authLoading || contentLoading)) {
      setHasStartedInitialLoad(true);
    }

    if (hasStartedInitialLoad && !isLoading && !dataReady) {
      setDataReady(true);
    }
  }, [accessStatus, authLoading, contentLoading, hasStartedInitialLoad, dataReady]);

  // Determine if we should show the loading screen.
  // Cached vaults should render immediately while access/content silently refresh.
  const hasCachedContentForRoute = hasCachedVaultData.current && Boolean(currentVault || publications.length > 0);
  const shouldShowLoading = !hasCachedContentForRoute && hasStartedInitialLoad && !dataReady;

  // Signed out at a public vault's app address: its public page is the one made for visitors (#494).
  const visitorRedirect = publicVaultRedirect({ signedIn: !!user, authLoading, vault });
  if (visitorRedirect) return <Navigate to={visitorRedirect} replace />;

  // Show loading state while access is being checked and content is loading.
  // Do not regress cached route transitions back to the cold-load phase screen.
  if (shouldShowLoading || (accessStatus === 'loading' && !hasCachedContentForRoute)) {
    return <PageLoadingShell message="loading_vault" selectedVaultId={vaultId ?? null} />;
  }

  // Only show access-related screens after access check is fully complete
  // This prevents flickering between states
  
  // Check if vault exists but access is denied/requestable
  // Only show "not found" after access check is complete and confirmed inaccessible
  const isVaultAccessible = vault || accessStatus === 'requestable' || accessStatus === 'pending';

  // The access check itself failed (network, timeout): that says nothing about access, so
  // offer a retry instead of the not-found screen below.
  if (accessStatus === 'error' && dataReady) {
    return <VaultAccessErrorScreen signedIn={!!user} onBack={goBack} onRetry={refresh} />;
  }
  if (!isVaultAccessible && accessStatus === 'denied' && dataReady) {
    return <VaultNotFoundScreen signedIn={!!user} onBack={goBack} />;
  }
  if (accessStatus === 'pending' && dataReady) {
    return <VaultRequestPendingScreen signedIn={!!user} onBack={goBack} />;
  }
  if (accessStatus === 'requestable' && vault && dataReady) {
    return (
      <VaultRequestAccessScreen
        vault={vault}
        signedIn={!!user}
        onBack={goBack}
        hasPendingRequest={hasPendingRequest}
        onRequest={() => (user ? void requestAccess('viewer') : signInToRequest())}
      />
    );
  }
  // At this point, we should have canView === true and a vault to display.
  if (!canView || !vault) {
    return <VaultAccessDeniedScreen signedIn={!!user} onBack={goBack} />;
  }

  // Determine vault visibility badge
  const visibilityBadge = (() => {
    switch (vault.visibility) {
      case 'public':
        return <Badge variant="secondary" className="font-mono text-xs gap-1 shrink-0"><Globe className="w-3 h-3" /> public</Badge>;
      case 'protected':
        return <Badge variant="secondary" className="font-mono text-xs gap-1 shrink-0"><Shield className="w-3 h-3" /> protected</Badge>;
      case 'private':
        return <Badge variant="secondary" className="font-mono text-xs gap-1 shrink-0"><Lock className="w-3 h-3" /> private</Badge>;
      default:
        return null;
    }
  })();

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
        selectedVaultId={currentVault?.id || null}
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

      <main className="flex-1 lg:pl-72 min-w-0 flex flex-col min-h-screen">
        {/* Vault Header */}
        <div className="border-b border-border bg-card/50 backdrop-blur-xl lg:sticky lg:top-0 lg:z-30 shrink-0">
          <div className="px-3 sm:px-4 py-1.5 sm:py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-wrap">
                {visibilityBadge}
                {isArchived && (
                  <Badge variant="outline" className="font-mono text-xs gap-1 shrink-0 text-muted-foreground">
                    <Archive className="w-3 h-3" />
                    archived
                  </Badge>
                )}
                {forkInfo?.forkedFrom && (
                  <Badge variant="outline" className="font-mono text-xs gap-1 shrink-0 text-muted-foreground">
                    <GitFork className="w-3 h-3" />
                    <Link to={getForkSourceHref(forkInfo.forkedFrom)} className="hover:text-foreground transition-colors">
                      {getForkSourceLabel(forkInfo.forkedFrom)}
                    </Link>
                  </Badge>
                )}
{forkInfo?.originalDeleted && (
                  <Badge variant="outline" className="font-mono text-xs gap-1 shrink-0 text-muted-foreground" title="forked from a vault that has since been deleted">
                    <GitFork className="w-3 h-3" />
                    deleted_vault
                  </Badge>
                )}
                {userRole === 'owner' && (
                  <Badge variant="outline" className="font-mono text-xs gap-1 shrink-0">
                    <Crown className="w-3 h-3" />
                    owner
                  </Badge>
                )}
                {userRole === 'editor' && (
                  <Badge variant="outline" className="font-mono text-xs gap-1 shrink-0">
                    <Edit className="w-3 h-3" />
                    editor
                  </Badge>
                )}
                {userRole === 'viewer' && (
                  <Badge variant="outline" className="font-mono text-xs gap-1 shrink-0">
                    <Eye className="w-3 h-3" />
                    viewer
                  </Badge>
                )}
                {!isOwner && vault.visibility === 'public' && userRole === 'viewer' && hasPendingRequest && pendingRequestRole === 'editor' && (
                  <Badge variant="outline" className="font-mono text-xs gap-1 shrink-0 text-neon-orange border-neon-orange">
                    <Clock className="w-3 h-3" />
                    edit_request_pending
                  </Badge>
                )}
                <span className="hidden min-[380px]:flex items-center gap-1 text-xs text-muted-foreground font-mono">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {/* Mobile: just the timeago, dropping the command-style prefix to save space */}
                    <span className="sm:hidden">
                      {lastActivity
                        ? formatTimeAgo(lastActivity.timestamp)
                        : currentVault?.updated_at
                          ? formatTimeAgo(new Date(currentVault.updated_at))
                          : 'unknown'
                      }
                    </span>
                    <span className="hidden sm:inline">
                      {lastActivity
                        ? `${lastActivity.userName || 'someone'}.last_update() // ${formatTimeAgo(lastActivity.timestamp)}`
                        : currentVault?.updated_at
                          ? `last_sync() // ${formatTimeAgo(new Date(currentVault.updated_at))}`
                          : 'last_sync() // unknown'
                      }
                    </span>
                  </span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Stats for owners */}
                {isOwner && currentVault && (
                  <>
                    <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground font-mono border border-input rounded-md px-3 h-8">
                      <Heart className="w-3.5 h-3.5" />
                      <span>{favoritesCount}</span>
                    </div>
                    <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground font-mono border border-input rounded-md px-3 h-8">
                      <GitFork className="w-3.5 h-3.5" />
                      <span>{forkCount}</span>
                    </div>
                  </>
                )}

                {currentVault && <QRCodeDialog vault={currentVault} onVaultUpdate={refetchVault} />}

                {/* a fork's editors: review what the original changed and take it in (#297) */}
                {currentVault && !isArchived && canEdit && forkInfo?.forkedFrom && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setForkSyncOpen(true)}
                    className="font-mono size-10 sm:w-auto sm:h-8"
                    title="review what the original changed since your last sync"
                    aria-label="sync from original"
                  >
                    <GitFork className="w-3.5 h-3.5" />
                    <span className="ml-2 hidden md:inline">sync</span>
                  </Button>
                )}

                {/* bibbi: the owner's vaults, and shared ones whose owner allowed it (refhub.io#447) */}
                {currentVault && !isArchived && canAskBibbi(isOwner, currentVault, userRole) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/bibbi/chat?vault=${currentVault.id}`)}
                    className="font-mono size-10 sm:w-auto sm:h-8"
                    title="ask bibbi about this vault"
                    aria-label="ask bibbi about this vault"
                  >
                    <BrandMark alt="" className="size-5 rounded-full bg-[hsl(var(--blush))] p-px" />
                    <span className="ml-2 hidden md:inline">ask bibbi</span>
                  </Button>
                )}

                {/* Health check for anyone with edit access to this vault */}
                {canEdit && currentVault && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsHealthCheckOpen(true)}
                    className="font-mono size-10 sm:w-auto sm:h-8"
                    title="run vault health check"
                    aria-label="Run vault health check"
                  >
                    <Stethoscope className="w-4 h-4" />
                    <span className="ml-2 hidden md:inline">health check</span>
                  </Button>
                )}

                {/* Fork and Favorite buttons for non-owners (viewers and editors) */}
                {!isOwner && currentVault && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleFavorite}
                      className={`font-mono size-10 sm:w-auto sm:h-8 ${isFavorite(currentVault.id) ? 'text-rose-500 border-rose-500/30' : ''}`}
                      title={isFavorite(currentVault.id) ? 'remove from favorites' : 'add to favorites'}
                    >
                      <Heart className={`w-4 h-4 ${isFavorite(currentVault.id) ? 'fill-rose-500' : ''}`} />
                      <span className="ml-2 hidden md:inline">{isFavorite(currentVault.id) ? 'favorited' : 'favorite'}</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleFork}
                      disabled={forking}
                      className="font-mono size-10 sm:w-auto sm:h-8"
                      title="fork vault"
                    >
                      <GitFork className="w-4 h-4" />
                      <span className="ml-2 hidden md:inline">fork</span>
                    </Button>
                    {vault.visibility === 'public' && user && userRole === 'viewer' && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => (user ? void requestAccess('editor') : signInToRequest())}
                        disabled={hasPendingRequest && pendingRequestRole === 'editor'}
                        className="font-mono size-10 sm:w-auto sm:h-8"
                        title="request edit access"
                      >
                        <PencilLine className="w-4 h-4" />
                        <span className="ml-2 hidden md:inline">{hasPendingRequest && pendingRequestRole === 'editor' ? 'edit requested' : 'request edit'}</span>
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {isArchived && (
          <div className="px-3 sm:px-4 py-2 bg-muted/30 border-b border-border text-xs font-mono text-muted-foreground flex items-center gap-2">
            <Archive className="w-3.5 h-3.5" />
            <span>this vault is archived — read-only, no further changes can be made</span>
          </div>
        )}

        <PublicationList
          publications={publications}
          paged={pagedSource}
          tags={tags}
          vaults={vaults.concat(sharedVaults)}
          vaultOwnerName={!isOwner && vaultOwner ? (vaultOwner.display_name || vaultOwner.username || undefined) : undefined}
          publicationTagsMap={publicationTagsMap}
          publicationVaultsMap={publicationVaultsMap}
          relationsCountMap={relationsCountMap}
          selectedVault={currentVault}
          isVaultContext={true}
          // Signed in is enough: the drop checks the target vault, and from a vault you only view
          // the copy is a paper of your own (#339).
          dragDisabled={!user}
          onAddPublication={canEdit ? () => setIsImportDialogOpen(true) : undefined}
          onOpenPublication={!canEdit ? (pub) => {
            setViewingPublication(pub);
          } : undefined}
          publicationActionLabel={!canEdit ? 'view' : 'edit'}
          onEditPublication={canEdit ? (pub) => {
            setEditingPublication(pub);
            currentlyEditingPublicationId.current = pub.id;
            setIsPublicationDialogOpen(true);
          } : undefined}
          onDeletePublication={canEdit ? (pub) => setDeleteConfirmation(pub) : undefined}
          onDeletePublications={canEdit ? (pubs) => pubs.length === 1 ? setDeleteConfirmation(pubs[0]) : setBulkDeleteConfirmation(pubs) : undefined}
          onExportBibtex={handleExportBibtex}
          onDiscoverRelated={canEdit ? (pubs) => {
            setAugmentPublications(pubs);
            setIsAugmentDialogOpen(true);
          } : undefined}
          onDiscoverByTopic={canEdit ? () => {
            setAugmentPublications([]);
            setIsAugmentDialogOpen(true);
          } : undefined}
          onMobileMenuOpen={() => setIsMobileSidebarOpen(true)}
          onOpenGraph={() => setIsGraphOpen(true)}
          onEditVault={isOwner && currentVault ? () => {
            setEditingVault(vault);
            setIsVaultDialogOpen(true);
          } : undefined}
          canEditTags={canEdit}
          onUpdateTag={canEdit ? handleUpdateTag : undefined}
          onDeleteTag={canEdit ? handleDeleteTag : undefined}
          onCreateTag={canEdit ? handleCreateTag : undefined}
          driveUrlsMap={pdfAssetsMap}
          syncDiffCounts={syncDiffCounts}
          syncLoadingIds={syncLoadingIds}
          syncCooldowns={syncCooldowns}
          onCheckPublicationSync={canEdit ? handleCheckPublicationSync : undefined}
          onUpdateReadingState={canEdit ? handleUpdateReadingState : undefined}
          isLoadingPublications={contentLoading && publications.length === 0}
          loadingMessage="loading_papers"
        />
      </main>

      <PublicationDialog
        open={isPublicationDialogOpen}
        onOpenChange={(open) => {
          setIsPublicationDialogOpen(open);
          if (!open) {
            setEditingPublication(null);
            currentlyEditingPublicationId.current = null;
            // Don't trigger a full refetch when closing - optimistic updates and realtime sync handle data changes
          }
        }}
        publication={editingPublication}
        vaults={vaults.concat(sharedVaults)} // Pass all user's vaults and shared vaults
        tags={tags}
        publicationTags={editingPublication ? publicationTagsMap[editingPublication.id] || [] : []}
        vaultPublications={wholeVaultReady?.publications ?? publications} // The whole vault for paper linking, once loaded
        wholeVault={wholeVaultReady}
        publicationVaults={editingPublication ? publicationVaultsMap[editingPublication.id] || [] : []} // Show which vaults this publication is already in
        currentVaultId={vaultId} // Pass current vault ID to pre-select when adding new paper
        driveUrl={editingPublication ? (pdfAssetsMap[editingPublication.id] ?? null) : null}
        // The dialog only opens for editors; if edit rights go while it's open, saving fails in
        // the database, which refuses the write, rather than calling a missing handler.
        onSave={handleSavePublication}
        onCreateTag={handleCreateTag}
        onAddToVaults={canEdit ? handleAddToVaults : undefined}
        onCheckSync={canEdit ? handleCheckPublicationSync : undefined}
        headerExtra={isOwner && editingPublication ? (
          <SyncedPaperNotice
            publicationId={editingPublication.id}
            onDetached={(patch) => {
              contentActions.updatePublication(editingPublication.id, patch);
              setEditingPublication((prev) => (prev ? { ...prev, ...patch } : prev));
            }}
          />
        ) : undefined}
        syncLoading={editingPublication ? syncLoadingIds.has(editingPublication.id) : false}
        syncCooldownSeconds={editingPublication ? syncCooldowns[editingPublication.id] || 0 : 0}
      />

      <PublicationViewDialog
        open={!!viewingPublication}
        onOpenChange={(open) => {
          if (!open) {
            setViewingPublication(null);
          }
        }}
        publication={viewingPublication}
        tags={viewingPublication ? tags.filter((tag) => (publicationTagsMap[viewingPublication.id] || []).includes(tag.id)) : []}
        allTags={tags}
        driveUrl={viewingPublication ? (pdfAssetsMap[viewingPublication.id] ?? null) : null}
        showWorkflowBadges
        // A signed-in viewer can copy the paper into a vault of their own (#339).
        copyTargetVaults={user && !canEdit ? copyTargetVaults : []}
        onAddToVaults={user && !canEdit ? handleAddToVaults : undefined}
      />

      <PublicationSyncDialog {...syncDialogProps} disabled={!canEdit} />

      <VaultAugmentDialog
        open={isAugmentDialogOpen && wholeVaultReady != null}
        onOpenChange={setIsAugmentDialogOpen}
        publications={augmentPublications}
        vaultPublications={wholeVaultReady?.publications ?? publications}
        onAddPaper={handleAddSSPaper}
        relations={wholeVaultReady?.publicationRelations ?? []}
        onApproveSuggestion={canEdit ? handleApproveAugmentSuggestion : undefined}
      />

      <AddImportDialog
        open={isImportDialogOpen}
        onOpenChange={setIsImportDialogOpen}
        vaults={[vault]}
        currentVaultId={vaultId || null}
        onImport={canEdit ? handleBulkImport : undefined}
        onAddToVaults={canEdit ? handleAddToVaults : undefined}
        onManualCreate={canEdit ? handleManualCreate : undefined}
        updatePdfAsset={canEdit ? updatePdfAsset : undefined}
      />

      <VaultDialog
          key={editingVault ? `${editingVault.id}-${editingVault.updated_at}` : 'new-vault'}
          open={isVaultDialogOpen}
          onOpenChange={(open) => {
            setIsVaultDialogOpen(open);
          }}
          vault={editingVault}
          // The panel works on its own copy of the papers and changes only their sections, so
          // only those fields come back: other changes made meanwhile stay.
          onPublicationsChange={(next) => updatePublications(next.map((pub) => ({
            id: pub.id,
            patch: { section_id: pub.section_id, section_position: pub.section_position },
          })))}
          onSave={!editingVault || ownsEditingVault ? handleSaveVault : undefined}
          onUpdate={refetchVault}
          onDelete={ownsEditingVault ? (vault) => {
            setDeleteVaultConfirmation(vault);
            setIsVaultDialogOpen(false);
          } : undefined}
          onArchive={ownsEditingVault ? (vault) => {
            setArchiveVaultConfirmation(vault);
            setIsVaultDialogOpen(false);
          } : undefined}
      />

      <ProfileDialog
        open={isProfileDialogOpen}
        onOpenChange={setIsProfileDialogOpen}
      />

      <CollectionAnalytics
        open={isGraphOpen && wholeVaultReady != null}
        onOpenChange={setIsGraphOpen}
        publications={wholeVaultReady?.publications ?? []}
        relations={wholeVaultReady?.publicationRelations ?? []}
        tags={tags}
        publicationTags={wholeVaultReady?.publicationTags ?? []}
        onSelectPublication={(pub) => {
          if (canEdit) {
            setEditingPublication(pub);
            currentlyEditingPublicationId.current = pub.id;
            setIsPublicationDialogOpen(true);
            return;
          }
          setViewingPublication(pub);
        }}
      />

      <ExportDialog
        open={isExportDialogOpen}
        onOpenChange={setIsExportDialogOpen}
        publications={exportPublications}
        vaultName={vault?.name}
        tags={tags}
        publicationTags={publicationTags}
      />

      <VaultHealthCheckDialog
        open={isHealthCheckOpen && wholeVaultReady != null}
        onOpenChange={setIsHealthCheckOpen}
        publications={wholeVaultReady?.publications ?? []}
        onApplyDiffs={handleApplyHealthCheckDiffs}
        disabled={!canEdit}
        publicationTags={wholeVaultReady?.publicationTags ?? []}
        driveUrlsMap={wholeVaultReady?.pdfAssetsMap ?? pdfAssetsMap}
      />

      {forkInfo?.forkedFrom && vaultId && (
        <ForkSyncDialog
          open={forkSyncOpen}
          onOpenChange={setForkSyncOpen}
          forkVaultId={vaultId}
          originalVaultId={forkInfo.forkedFrom.id}
          originalLabel={getForkSourceLabel(forkInfo.forkedFrom)}
          onApplied={() => { void refreshVaultContent(); void refetchVault(); }}
        />
      )}

      <AlertDialog open={!!deleteConfirmation} onOpenChange={() => setDeleteConfirmation(null)}>
        <AlertDialogContent className="border-2 bg-card/95 backdrop-blur-xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-bold font-mono">remove_from_vault?</AlertDialogTitle>
            <AlertDialogDescription className="font-mono text-sm">
              // this_will_remove "{deleteConfirmation?.title}" from this vault
              <br />
              // the original paper will remain in your all_papers collection
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="font-mono">cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeletePublication} className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-mono">
              remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={bulkDeleteConfirmation.length > 0} onOpenChange={() => setBulkDeleteConfirmation([])}>
        <AlertDialogContent className="border-2 bg-card/95 backdrop-blur-xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-bold font-mono">remove_from_vault?</AlertDialogTitle>
            <AlertDialogDescription className="font-mono text-sm">
              // this_will_remove {bulkDeleteConfirmation.length} paper{bulkDeleteConfirmation.length !== 1 ? 's' : ''} from this vault
              <br />
              // the original papers will remain in your all_papers collection
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="font-mono">cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleBulkDeletePublications} className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-mono">
              remove({bulkDeleteConfirmation.length})
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <VaultRemovalDialogs
        deleteTarget={deleteVaultConfirmation}
        onDeleteTargetChange={setDeleteVaultConfirmation}
        archiveTarget={archiveVaultConfirmation}
        onArchiveTargetChange={setArchiveVaultConfirmation}
        onDeleted={afterVaultDeleted}
        onArchived={afterVaultArchived}
      />

      <DragOverlay modifiers={[snapCenterToCursor]} style={{ width: 'fit-content' }}>
        <VaultDragOverlayContent activeDrag={vaultDnd.activeDrag} />
      </DragOverlay>
    </div>
    </DndContext>
  );
}
