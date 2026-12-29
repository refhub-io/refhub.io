// The signed-in half of the app shell (#511): the sidebar, one drag-and-drop context, and the vault
// and profile dialogs. The dialogs are lazy chunks: carried in the app's entry code, they cost every
// page, signed out ones too (Lighthouse, mobile: about 110 KB gzipped and a slower first paint).
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, matchPath, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { DndContext, DragOverlay } from '@dnd-kit/core';
import { snapCenterToCursor } from '@dnd-kit/modifiers';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useVaults } from '@/hooks/useVaults';
import { useVaultDragAndDrop } from '@/hooks/useVaultDragAndDrop';
import { useVaultLifecycle } from '@/hooks/useVaultLifecycle';
import { useSidebarCollapsed } from '@/hooks/useSidebarCollapsed';
import { useHotkeys } from '@/hooks/useKeyboardNavigation';
import { getShortcut } from '@/config/kbd.config';
import { cn } from '@/lib/utils';
import { VaultDragOverlayContent } from '@/components/dnd/VaultDragOverlayContent';
import { PageLoader } from '@/components/ui/loading';
import type { Vault } from '@/types/database';
import { AppShellContext, type AppShellApi, type DropHandler, type EditVaultOptions, type VaultChange, type VaultsChangedListener } from './appShellContext';
import { Sidebar } from './Sidebar';

// The dialogs load the first time one opens, not with every page.
const VaultDialog = lazy(() => import('@/components/vaults/VaultDialog').then((m) => ({ default: m.VaultDialog })));
const VaultRemovalDialogs = lazy(() => import('@/components/vaults/VaultRemovalDialogs').then((m) => ({ default: m.VaultRemovalDialogs })));
const ProfileDialog = lazy(() => import('@/components/profile/ProfileDialog').then((m) => ({ default: m.ProfileDialog })));

export default function SignedInShell() {
  const { user } = useAuth();
  const { profile, refetch: refetchProfile } = useProfile();
  const { ownedVaults, sharedVaults, sharedVaultRoles } = useVaults();
  const { createVault, updateVault } = useVaultLifecycle();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  // Desktop only: the sidebar folded to icons, remembered per person; `[` folds it, `]` unfolds it.
  const sidebar = useSidebarCollapsed(user?.id);
  const { set: setSidebarCollapsed } = sidebar;
  const sidebarDefs = useMemo(() => [
    { ...getShortcut('global', 'foldSidebar'), handler: () => { setSidebarCollapsed(true); return true; } },
    { ...getShortcut('global', 'unfoldSidebar'), handler: () => { setSidebarCollapsed(false); return true; } },
  ], [setSidebarCollapsed]);
  useHotkeys('global', sidebarDefs);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [vaultDialog, setVaultDialog] = useState<{ open: boolean; vault: Vault | null; options: EditVaultOptions }>({ open: false, vault: null, options: {} });
  const [deleteTarget, setDeleteTarget] = useState<Vault | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Vault | null>(null);
  // Each dialog's code loads when it first opens, and stays mounted after so it can animate closed.
  const [loaded, setLoaded] = useState({ vault: false, profile: false, removal: false });
  useEffect(() => {
    setLoaded((l) => ({
      vault: l.vault || vaultDialog.open,
      profile: l.profile || isProfileOpen,
      removal: l.removal || !!deleteTarget || !!archiveTarget,
    }));
  }, [vaultDialog.open, isProfileOpen, deleteTarget, archiveTarget]);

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
            collapsed={sidebar.collapsed}
            onToggleCollapsed={sidebar.toggle}
          />
          <main className={cn('flex-1 min-w-0 flex flex-col min-h-screen motion-safe:transition-[padding] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]', sidebar.collapsed ? 'lg:pl-20' : 'lg:pl-72')}>
            <Suspense fallback={<PageLoader message="loading_refhub" />}><Outlet /></Suspense>
          </main>
        </div>
        <DragOverlay modifiers={[snapCenterToCursor]} style={{ width: 'fit-content' }}>
          <VaultDragOverlayContent activeDrag={vaultDnd.activeDrag} />
        </DragOverlay>
      </DndContext>

      <Suspense fallback={null}>
      {loaded.vault && <VaultDialog
        open={vaultDialog.open}
        onOpenChange={(open) => setVaultDialog((d) => ({ ...d, open, options: open ? d.options : {} }))}
        vault={editing}
        initialRequestId={vaultDialog.options.requestId}
        onSave={saveVault}
        onUpdate={() => { if (editing) vaultsChanged(editing, 'updated'); }}
        onPublicationsChange={vaultDialog.options.onPublicationsChange}
        onDelete={(vault) => { setDeleteTarget(vault); setVaultDialog((d) => ({ ...d, open: false })); }}
        onArchive={editing?.user_id === user?.id ? (vault) => { setArchiveTarget(vault); setVaultDialog((d) => ({ ...d, open: false })); } : undefined}
      />}
      {loaded.removal && <VaultRemovalDialogs
        deleteTarget={deleteTarget}
        onDeleteTargetChange={setDeleteTarget}
        archiveTarget={archiveTarget}
        onArchiveTargetChange={setArchiveTarget}
        onDeleted={(vault) => afterRemoval(vault, 'deleted')}
        onArchived={(vault) => afterRemoval(vault, 'archived')}
      />}
      {loaded.profile && <ProfileDialog
        open={isProfileOpen}
        onOpenChange={(open) => { setIsProfileOpen(open); if (!open) refetchProfile(); }}
      />}
      </Suspense>
    </AppShellContext.Provider>
  );
}
