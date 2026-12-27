// One app shell (#511): the layout route around the app's pages. It owns the frame every page used to
// draw for itself, so navigating keeps it instead of rebuilding it:
// - waiting for sign-in (no layout that depends on it before it's known);
// - the sidebar (signed in only), its room (lg:pl-72) and the mobile menu's state;
// - the vault dialog (create, edit) with its delete / archive confirmations, and the profile modal,
//   including ?createVault=1 and ?openVault=<id>[&request=<id>] on any page;
// - one drag-and-drop context, so a paper card dragged onto a sidebar vault works on every page that
//   registers what a drop does (useShellDropHandler);
// - a loader in the content area while a page's code loads, the sidebar staying put.
// Pages render only their content, and reach the shell through useAppShell().
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Navigate, Outlet, matchPath, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { DndContext, DragOverlay } from '@dnd-kit/core';
import { snapCenterToCursor } from '@dnd-kit/modifiers';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useVaults } from '@/hooks/useVaults';
import { useVaultDragAndDrop } from '@/hooks/useVaultDragAndDrop';
import { useVaultLifecycle } from '@/hooks/useVaultLifecycle';
import { VaultDragOverlayContent } from '@/components/dnd/VaultDragOverlayContent';
import { VaultDialog } from '@/components/vaults/VaultDialog';
import { VaultRemovalDialogs } from '@/components/vaults/VaultRemovalDialogs';
import { ProfileDialog } from '@/components/profile/ProfileDialog';
import { PageLoader } from '@/components/ui/loading';
import type { Vault } from '@/types/database';
import { AppShellContext, type AppShellApi, type DropHandler, type EditVaultOptions, type VaultChange, type VaultsChangedListener } from './appShellContext';
import { Sidebar } from './Sidebar';

/** A page for signed-in people only: signed out, it sends the visitor to `to`. */
export function RequireAuth({ to = '/', children }: { to?: string; children: ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to={to} replace />;
  return <>{children}</>;
}

export function AppShell() {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader message="loading_refhub" fullScreen />;
  if (!user) {
    // Signed out: public pages draw full width with their own top bar.
    // The one main landmark is the shell's, signed in or out: pages never draw their own.
    return (
      <SignedOutShell>
        <main className="min-h-screen bg-background flex flex-col">
          <Suspense fallback={<PageLoader message="loading_refhub" />}><Outlet /></Suspense>
        </main>
      </SignedOutShell>
    );
  }
  return <SignedInShell />;
}

/** Signed out there's no sidebar, but pages still ask the shell (a no-op menu, the sign-in page for vault actions). */
function SignedOutShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const api = useMemo<AppShellApi>(() => ({
    isMobileMenuOpen: false,
    openMobileMenu: () => {},
    openCreateVault: () => navigate('/auth'),
    openEditVault: () => navigate('/auth'),
    onVaultsChanged: () => () => {},
    setDropHandler: () => {},
  }), [navigate]);
  return <AppShellContext.Provider value={api}>{children}</AppShellContext.Provider>;
}

function SignedInShell() {
  const { user } = useAuth();
  const { profile, refetch: refetchProfile } = useProfile();
  const { ownedVaults, sharedVaults, sharedVaultRoles } = useVaults();
  const { createVault, updateVault } = useVaultLifecycle();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [vaultDialog, setVaultDialog] = useState<{ open: boolean; vault: Vault | null; options: EditVaultOptions }>({ open: false, vault: null, options: {} });
  const [deleteTarget, setDeleteTarget] = useState<Vault | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Vault | null>(null);

  const listeners = useRef(new Set<VaultsChangedListener>());
  const vaultsChanged = useCallback((vault: Vault, change: VaultChange) => { for (const listener of listeners.current) listener(vault, change); }, []);
  const dropHandler = useRef<DropHandler | null>(null);

  // Closing the mobile menu when the page changes (a vault row, a link in it).
  useEffect(() => { setIsMobileMenuOpen(false); }, [location.pathname]);

  const vaultDnd = useVaultDragAndDrop({
    userId: user?.id ?? null,
    ownedVaults,
    sharedVaults,
    sharedVaultRoles,
    onAddPublicationsToVault: async (ids: string[], vaultId: string) => { await dropHandler.current?.(ids, vaultId); },
  });

  const openCreateVault = useCallback(() => setVaultDialog({ open: true, vault: null, options: {} }), []);
  const openEditVault = useCallback((vault: Vault, options: EditVaultOptions = {}) => setVaultDialog({ open: true, vault, options }), []);

  // ?createVault=1 and ?openVault=<id>[&request=<id>]: links from other places (notifications, the
  // signed-out "new vault"), on any page. The parameters are removed once used; each address is
  // handled once, and only the vault ids matter (not the lists' identity).
  const allVaults = useRef<Vault[]>([]);
  allVaults.current = [...ownedVaults, ...sharedVaults];
  const vaultIds = allVaults.current.map((v) => v.id).join(',');
  const handledSearch = useRef<string | null>(null);
  const latest = useRef({ navigate, pathname: location.pathname });
  latest.current = { navigate, pathname: location.pathname };
  useEffect(() => {
    const create = searchParams.get('createVault');
    const openId = searchParams.get('openVault');
    const search = searchParams.toString();
    if ((!create && !openId) || handledSearch.current === search) return;
    const found = openId ? allVaults.current.find((v) => v.id === openId) : null;
    if (openId && !found) return; // the vaults are still loading
    handledSearch.current = search;
    if (create) openCreateVault();
    else if (found) openEditVault(found, { requestId: searchParams.get('request') ?? undefined });
    const next = new URLSearchParams(searchParams);
    for (const key of ['createVault', 'openVault', 'request']) next.delete(key);
    const rest = next.toString();
    latest.current.navigate({ pathname: latest.current.pathname, search: rest ? `?${rest}` : '' }, { replace: true });
  }, [searchParams, vaultIds, openCreateVault, openEditVault]);

  const api = useMemo<AppShellApi>(() => ({
    isMobileMenuOpen,
    openMobileMenu: () => setIsMobileMenuOpen(true),
    openCreateVault,
    openEditVault,
    onVaultsChanged: (listener) => { listeners.current.add(listener); return () => listeners.current.delete(listener); },
    setDropHandler: (handler) => { dropHandler.current = handler; },
  }), [isMobileMenuOpen, openCreateVault, openEditVault]);

  const selectedVaultId = matchPath('/vault/:id', location.pathname)?.params.id ?? null;
  const editing = vaultDialog.vault;

  // Throws on failure, after a toast, so the dialog stays open.
  const saveVault = async (data: Partial<Vault>) => {
    if (editing) {
      const updated = await updateVault(editing.id, data);
      setVaultDialog((d) => ({ ...d, vault: updated }));
      vaultsChanged(updated, 'saved');
      return updated;
    }
    const created = await createVault(data);
    setVaultDialog({ open: false, vault: null, options: {} });
    vaultsChanged(created, 'saved');
    navigate(`/vault/${created.id}`);
    return created;
  };
  // A deleted vault's own page has nothing to show; an archived one stays, marked archived.
  const afterRemoval = (vault: Vault, change: 'deleted' | 'archived') => {
    setVaultDialog({ open: false, vault: null, options: {} });
    vaultsChanged(vault, change);
    if (change === 'deleted' && selectedVaultId === vault.id) navigate('/dashboard');
  };

  return (
    <AppShellContext.Provider value={api}>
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
            selectedVaultId={selectedVaultId}
            onSelectVault={(vaultId) => navigate(vaultId ? `/vault/${vaultId}` : '/dashboard')}
            onCreateVault={openCreateVault}
            onEditVault={(vault) => openEditVault(vault)}
            isMobileOpen={isMobileMenuOpen}
            onMobileClose={() => setIsMobileMenuOpen(false)}
            profile={profile}
            onEditProfile={() => setIsProfileOpen(true)}
          />
          <main className="flex-1 lg:pl-72 min-w-0 flex flex-col min-h-screen">
            <Suspense fallback={<PageLoader message="loading_refhub" />}><Outlet /></Suspense>
          </main>
        </div>
        <DragOverlay modifiers={[snapCenterToCursor]} style={{ width: 'fit-content' }}>
          <VaultDragOverlayContent activeDrag={vaultDnd.activeDrag} />
        </DragOverlay>
      </DndContext>

      <VaultDialog
        open={vaultDialog.open}
        onOpenChange={(open) => setVaultDialog((d) => ({ ...d, open, options: open ? d.options : {} }))}
        vault={editing}
        initialRequestId={vaultDialog.options.requestId}
        onSave={saveVault}
        onUpdate={() => { if (editing) vaultsChanged(editing, 'updated'); }}
        onPublicationsChange={vaultDialog.options.onPublicationsChange}
        onDelete={(vault) => { setDeleteTarget(vault); setVaultDialog((d) => ({ ...d, open: false })); }}
        onArchive={editing?.user_id === user?.id ? (vault) => { setArchiveTarget(vault); setVaultDialog((d) => ({ ...d, open: false })); } : undefined}
      />
      <VaultRemovalDialogs
        deleteTarget={deleteTarget}
        onDeleteTargetChange={setDeleteTarget}
        archiveTarget={archiveTarget}
        onArchiveTargetChange={setArchiveTarget}
        onDeleted={(vault) => afterRemoval(vault, 'deleted')}
        onArchived={(vault) => afterRemoval(vault, 'archived')}
      />
      <ProfileDialog
        open={isProfileOpen}
        onOpenChange={(open) => { setIsProfileOpen(open); if (!open) refetchProfile(); }}
      />
    </AppShellContext.Provider>
  );
}
