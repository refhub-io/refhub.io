import { useEffect, useState, useMemo, useCallback } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import {
  FolderOpen,
  Plus,
  LogOut,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Library,
  Globe,
  Scroll,
  Lock,
  Shield,
  Users,
  Settings,
  MoreVertical,
  Heart,
  Share2,
  GripVertical,
  Sparkles,
  Archive,
  Bell,
  Inbox as InboxIcon,
  PanelLeftClose,
} from 'lucide-react';
import { SortableContext, verticalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { DndContext, DragOverlay, PointerSensor, KeyboardSensor, useSensor, useSensors, DragStartEvent, DragEndEvent } from '@dnd-kit/core';
import { snapCenterToCursor } from '@dnd-kit/modifiers';
import { BrandMark, Wordmark } from '@/components/branding/BrandMark';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useVaults } from '@/hooks/useVaults';
import { useRememberedHeight } from '@/hooks/useRememberedHeight';
import { Vault } from '@/types/database';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { avatarSeed } from '@/lib/avatarSeed';
import { Profile } from '@/hooks/useProfile';
import { useVaultFavorites } from '@/hooks/useVaultFavorites';
import { useInbox } from '@/hooks/useInbox';
import { useNotifications } from '@/hooks/useNotifications';
import { useVaultFavoritesOrder } from '@/hooks/useVaultFavoritesOrder';
import { useSidebarSectionState } from '@/hooks/useSidebarSectionState';
import { resolveVaultDragEndAction } from '@/lib/vaultSidebarDnd';
import { BugReportButton } from './BugReportButton';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { ThemeToggle } from './ThemeToggle';
import { useKeyboardNavigation, useHotkeys } from '@/hooks/useKeyboardNavigation';
import { KbdHint } from '@/components/ui/KbdHint';
import { getShortcut } from '@/config/kbd.config';
import { KeyboardShortcutsButton } from '@/components/ui/KeyboardHelpOverlay';
import { useWhatsNew } from '@/contexts/WhatsNewContext';
import { SortableVaultRow } from '@/components/dnd/SortableVaultRow';
import { VaultDragOverlayContent } from '@/components/dnd/VaultDragOverlayContent';
import type { ActiveVaultDrag } from '@/hooks/useVaultDragAndDrop';
import { SidebarRail } from './SidebarRail';
import { badgeText, type SidebarNavItem } from './sidebarNav';
import { copyrightLine } from '@/lib/copyright';

/** Vaults shown per sidebar section before a "show more" toggle appears — keeps
 * the sidebar scannable and matches the 1-9 keybind range for owned vaults. */
const VISIBLE_VAULT_LIMIT = 9;
/** How long the sidebar takes to fold or unfold; the page's padding uses the same timing. */
const FOLD_MS = 300;

export interface SidebarProps {
  /** Owned vaults, already in the user's custom sidebar order. */
  vaults: Vault[];
  sharedVaults?: Vault[];
  /** Vault ids a dragged paper may be dropped on (owned + editable shared). */
  droppableVaultIds?: Set<string>;
  /** True while a paper (not a vault) is being dragged — gates the
   * "drop here" row highlight so it doesn't also fire while reordering. */
  isDraggingPublication?: boolean;
  selectedVaultId: string | null;
  onSelectVault: (vaultId: string | null) => void;
  onCreateVault: () => void;
  onEditVault?: (vault: Vault) => void;
  isMobileOpen: boolean;
  onMobileClose: () => void;
  profile?: Profile | null;
  onEditProfile?: () => void;
  /** Desktop only: folded to icons. Phones always get the full menu. */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}

export function Sidebar({
  vaults,
  sharedVaults = [],
  droppableVaultIds,
  isDraggingPublication = false,
  selectedVaultId,
  onSelectVault,
  onCreateVault,
  onEditVault,
  isMobileOpen,
  onMobileClose,
  profile,
  onEditProfile,
  collapsed = false,
  onToggleCollapsed,
}: SidebarProps) {
  const {
    vaultsExpanded: isVaultsExpanded,
    sharedExpanded: isSharedExpanded,
    favoritesExpanded: isFavoritesExpanded,
    archivedExpanded: isArchivedExpanded,
    toggle: toggleSidebarSection,
  } = useSidebarSectionState();
  // Folding glides: the full sidebar keeps its width inside the narrowing frame and fades, and
  // the icons come in once the frame has settled. Unfolding shows the full sidebar at once,
  // revealed as the frame widens. Reduced motion skips the wait.
  const [railReady, setRailReady] = useState(collapsed);
  if (!collapsed && railReady) setRailReady(false);
  useEffect(() => {
    if (!collapsed || railReady) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const timer = window.setTimeout(() => setRailReady(true), reduce ? 0 : FOLD_MS);
    return () => window.clearTimeout(timer);
  }, [collapsed, railReady]);
  const showRail = collapsed && railReady;
  const [showAllOwnedVaults, setShowAllOwnedVaults] = useState(false);
  const [showAllSharedVaults, setShowAllSharedVaults] = useState(false);
  const [showAllFavoriteVaults, setShowAllFavoriteVaults] = useState(false);
  const [showAllArchivedVaults, setShowAllArchivedVaults] = useState(false);
  const { user, signOut } = useAuth();
  // Before the first list of vaults arrives (a first visit; later ones draw from the cache), hold
  // the space the list took last time, so new_vault and what follows don't move when it lands. With
  // nothing remembered (a new browser) the space is a guess, so new_vault waits for the list.
  const { loading: vaultsLoading } = useVaults();
  const vaultRows = useRememberedHeight(`sidebar-vaults:${user?.id ?? 'anon'}`, !vaultsLoading, 132);
  const { favoriteVaults } = useVaultFavorites();
  const { items: pendingInboxItems } = useInbox();
  const { unreadCount } = useNotifications();
  const { orderFavorites, reorder: reorderFavorites } = useVaultFavoritesOrder(user?.id);
  const [activeFavoriteDrag, setActiveFavoriteDrag] = useState<ActiveVaultDrag | null>(null);
  const { hasUnseen, openDialog: openWhatsNew } = useWhatsNew();
  const navigate = useNavigate();
  const location = useLocation();
  // Derive active vault from URL for instant feedback on click
  // This makes the vault appear selected immediately without waiting for data to load
  const vaultIdFromUrl = location.pathname.startsWith('/vault/') 
    ? location.pathname.split('/vault/')[1]?.split('/')[0] 
    : null;
  const activeVaultId = vaultIdFromUrl || selectedVaultId;

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth');
  };

  useEffect(() => {
    if (!isMobileOpen) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const onResize = () => {
      if (desktop.matches) onMobileClose();
    };
    desktop.addEventListener('change', onResize);
    return () => desktop.removeEventListener('change', onResize);
  }, [isMobileOpen, onMobileClose]);

  const navigationLink = "flex items-center gap-3 rounded-xl border border-transparent px-4 py-3 text-sm font-semibold text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-primary aria-[current=page]:text-sidebar-primary-foreground";
  const isCodexActive = location.pathname === '/codex';
  const isUsersActive = location.pathname === '/users';
  const isInboxActive = location.pathname === '/inbox';
  const isActivityActive = location.pathname === '/activity';
  const isBibbiActive = location.pathname.startsWith('/bibbi/chat');
  const isCollectionsActive = location.pathname.startsWith('/collections');
  // Dashboard is active when on /dashboard or on / without a vault selected
  const isDashboardActive = location.pathname === '/dashboard' || (location.pathname === '/' && !activeVaultId);

  // One list for the full sidebar and the folded one, so they can't disagree.
  const navItems: SidebarNavItem[] = [
    { to: '/inbox', label: 'inbox', icon: <InboxIcon className="size-[18px] shrink-0" />, active: isInboxActive, badge: pendingInboxItems.length },
    {
      to: '/bibbi/chat', label: 'bibbi', active: isBibbiActive,
      icon: <BrandMark alt="" className="size-5 rounded-full bg-[hsl(var(--blush))] p-px" />,
      extra: <span className="rounded-full border border-current px-1.5 py-px font-mono text-[10px] leading-4">preview</span>,
    },
    { to: '/activity', label: 'activity', icon: <Bell className="size-[18px] shrink-0" />, active: isActivityActive, badge: unreadCount },
    { to: '/dashboard', label: 'all_papers', icon: <Library className="size-[18px] shrink-0" />, active: isDashboardActive, onClick: () => onSelectVault(null) },
    { to: '/collections', label: 'smart_collections', icon: <Sparkles className="size-[18px] shrink-0" />, active: isCollectionsActive },
    { to: '/codex', label: 'the_codex', icon: <Scroll className="size-[18px] shrink-0" />, active: isCodexActive, onboardingTarget: 'codex-link' },
    { to: '/users', label: 'researchers', icon: <Users className="size-[18px] shrink-0" />, active: isUsersActive, onboardingTarget: 'researchers-link' },
  ];

  // ─── Vault list keyboard navigation ─────────────────────────────────────────
  // Every list here is memoized end-to-end (slice → ids) so a drag in progress
  // — which re-renders the sidebar on every pointer move via dnd-kit's own
  // context updates — doesn't hand SortableContext a brand-new `items` array
  // each frame purely because .slice() allocates a fresh one every render.
  // Archived vaults move out of every other section into their own -- filter
  // them out at the source, before pagination, so "+N more" counts and slices
  // reflect only the non-archived vaults actually shown in each section.
  const nonArchivedVaults = useMemo(() => vaults.filter((v) => !v.archived_at), [vaults]);
  const nonArchivedSharedVaults = useMemo(() => sharedVaults.filter((v) => !v.archived_at), [sharedVaults]);

  const visibleOwnedVaults = useMemo(
    () => (showAllOwnedVaults ? nonArchivedVaults : nonArchivedVaults.slice(0, VISIBLE_VAULT_LIMIT)),
    [nonArchivedVaults, showAllOwnedVaults],
  );
  const hiddenOwnedVaultCount = Math.max(0, nonArchivedVaults.length - VISIBLE_VAULT_LIMIT);
  const vaultIds = useMemo(() => visibleOwnedVaults.map((v) => v.id), [visibleOwnedVaults]);

  const visibleSharedVaults = useMemo(
    () => (showAllSharedVaults ? nonArchivedSharedVaults : nonArchivedSharedVaults.slice(0, VISIBLE_VAULT_LIMIT)),
    [nonArchivedSharedVaults, showAllSharedVaults],
  );
  const hiddenSharedVaultCount = Math.max(0, nonArchivedSharedVaults.length - VISIBLE_VAULT_LIMIT);
  const sharedVaultIds = useMemo(() => visibleSharedVaults.map((v) => v.id), [visibleSharedVaults]);

  const nonArchivedFavoriteVaults = useMemo(() => favoriteVaults.filter((v) => !v.archived_at), [favoriteVaults]);
  const orderedFavoriteVaults = useMemo(() => orderFavorites(nonArchivedFavoriteVaults), [orderFavorites, nonArchivedFavoriteVaults]);
  const visibleFavoriteVaults = useMemo(
    () => (showAllFavoriteVaults ? orderedFavoriteVaults : orderedFavoriteVaults.slice(0, VISIBLE_VAULT_LIMIT)),
    [orderedFavoriteVaults, showAllFavoriteVaults],
  );

  // Archived: union of owned + shared + favorited vaults that are archived,
  // deduped by id (a vault could be both shared-with-you and favorited).
  // Most-recently-archived first; this list never needs drag-reordering.
  const archivedVaults = useMemo(() => {
    const byId = new Map<string, Vault>();
    for (const v of [...vaults, ...sharedVaults, ...favoriteVaults]) {
      if (v.archived_at) byId.set(v.id, v);
    }
    return Array.from(byId.values()).sort((a, b) =>
      (b.archived_at as string).localeCompare(a.archived_at as string)
    );
  }, [vaults, sharedVaults, favoriteVaults]);
  const visibleArchivedVaults = useMemo(
    () => (showAllArchivedVaults ? archivedVaults : archivedVaults.slice(0, VISIBLE_VAULT_LIMIT)),
    [archivedVaults, showAllArchivedVaults],
  );
  const hiddenArchivedVaultCount = Math.max(0, archivedVaults.length - VISIBLE_VAULT_LIMIT);
  const hiddenFavoriteVaultCount = Math.max(0, orderedFavoriteVaults.length - VISIBLE_VAULT_LIMIT);
  const favoriteVaultIds = useMemo(() => visibleFavoriteVaults.map((v) => v.id), [visibleFavoriteVaults]);

  // Favorites reordering is self-contained (its own DndContext) so it works on
  // every page the sidebar renders on, not just Dashboard/VaultDetail — unlike
  // "drag paper onto vault", it never needs to see anything outside the sidebar.
  const favoritesSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleFavoriteDragStart = useCallback((event: DragStartEvent) => {
    const vault = orderedFavoriteVaults.find((v) => v.id === String(event.active.id));
    setActiveFavoriteDrag(vault ? { type: 'vault', vault } : null);
  }, [orderedFavoriteVaults]);

  const handleFavoriteDragEnd = useCallback((event: DragEndEvent) => {
    setActiveFavoriteDrag(null);
    const action = resolveVaultDragEndAction({
      active: {
        id: String(event.active.id),
        data: event.active.data.current as { type?: 'publication' | 'vault' | 'favorite' } ?? {},
      },
      over: event.over
        ? { id: String(event.over.id), data: event.over.data.current as { type?: 'publication' | 'vault' | 'favorite' } ?? {} }
        : null,
    });
    if (action.type === 'reorder-favorites') {
      reorderFavorites(favoriteVaults, action.activeVaultId, action.overVaultId);
    }
  }, [reorderFavorites, favoriteVaults]);

  const handleFavoriteDragCancel = useCallback(() => setActiveFavoriteDrag(null), []);

  const handleVaultOpen = useCallback(
    (id: string) => {
      navigate(`/vault/${id}`);
      onMobileClose();
    },
    [navigate, onMobileClose],
  );

  const vaultKb = useKeyboardNavigation({
    context: 'vault-list',
    itemIds: vaultIds,
    onOpen: handleVaultOpen,
    activateOnMount: false,
  });

  // Global 1-9 shortcuts to jump directly to vaults
  const vaultNumberDefs = useMemo(
    () =>
      vaults.slice(0, 9).map((vault, i) => ({
        combo: String(i + 1),
        description: `Open vault ${i + 1}`,
        handler: () => {
          navigate(`/vault/${vault.id}`);
          onMobileClose();
          return true;
        },
      })),
    [vaults, navigate, onMobileClose],
  );

  useHotkeys('global', vaultNumberDefs);

  // Global "o" shortcut: open settings for the current vault
  useHotkeys(
    'global',
    [
      {
        combo: getShortcut('global', 'vaultSettings').combo,
        description: getShortcut('global', 'vaultSettings').description,
        handler: () => {
          if (!activeVaultId || !onEditVault) return false;
          // Search the same owned+shared+favorited union archivedVaults itself
          // is built from (see above) -- vaults alone is owned-only, so a
          // shared or favorited-but-not-owned vault (still eligible for the
          // archived section) would otherwise never resolve here even when
          // its settings dialog is legitimately reachable (e.g. read-only
          // viewing for a share).
          const vault = [...vaults, ...sharedVaults, ...favoriteVaults].find((v) => v.id === activeVaultId);
          if (vault) { onEditVault(vault); return true; }
          return false;
        },
      },
    ],
  );

  const profileName = profile?.display_name || user?.email?.split('@')[0] || 'User';
  const profileHandle = profile?.username ? `@${profile.username}` : user?.email;

  const content = (
    <>
        <div className="flex items-center p-4 lg:p-5 border-b border-sidebar-border">
          <Wordmark />
          {onToggleCollapsed && !isMobileOpen && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="fold the sidebar"
              title={`fold the sidebar (${getShortcut('global', 'foldSidebar').combo})`}
              onClick={onToggleCollapsed}
              className="ml-auto hidden size-9 text-muted-foreground hover:text-sidebar-foreground lg:inline-flex"
            >
              <PanelLeftClose className="size-[18px]" />
            </Button>
          )}
        </div>

        {/* Navigation */}
        <nav aria-label="workspace" className="lg:flex-1 lg:overflow-y-auto lg:[scrollbar-gutter:stable] scrollbar-thin p-3 lg:p-4 space-y-1 lg:space-y-2 lg:min-h-0">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => {
                item.onClick?.();
                onMobileClose();
              }}
              data-onboarding-target={item.onboardingTarget}
              aria-current={item.active ? 'page' : undefined}
              className={navigationLink}
            >
              {item.icon}
              <span className="font-mono flex-1">{item.label}</span>
              {item.extra}
              {item.badge ? (
                <span className="min-w-5 h-5 px-1 rounded-full bg-foreground text-[10px] font-bold flex items-center justify-center text-background">
                  {badgeText(item.badge)}
                </span>
              ) : null}
            </Link>
          ))}

          <div className="pt-4">
            <button
              aria-expanded={isVaultsExpanded}
              onClick={() => toggleSidebarSection('vaultsExpanded')}
              data-onboarding-target="vaults-section"
              className="w-full flex items-center justify-between px-4 min-h-10 lg:min-h-0 py-2 text-xs font-bold tracking-wide text-muted-foreground hover:text-foreground transition-colors font-mono"
            >
              <span className="flex items-center gap-2">
                <FolderOpen className="w-3.5 h-3.5" />
                my_vaults
                <span className="hidden lg:inline-flex">
                  <KbdHint shortcut={['1', '‥', '9']} size="sm" />
                </span>
              </span>
              {isVaultsExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>

            {isVaultsExpanded && (
              <div className="mt-2 space-y-1" role="group" aria-label="my vaults" data-onboarding-target="vault-list">
                {vaultsLoading ? (
                  <div aria-hidden="true" style={{ height: vaultRows.height }} className="rounded-xl bg-sidebar-accent/30 motion-safe:animate-pulse" />
                ) : (
                <div ref={vaultRows.ref} className="space-y-1">
                <SortableContext items={vaultIds} strategy={verticalListSortingStrategy}>
                  {visibleOwnedVaults.map((vault, index) => (
                    <SortableVaultRow key={vault.id} vaultId={vault.id}>
                      {({ ref, style, isOver, isDragging, dragHandleProps }) => (
                        <div
                          ref={ref}
                          style={style}
                          {...vaultKb.itemProps(index)}
                          tabIndex={-1}
                          role="group"
                          aria-label={vault.name}
                          className={cn(
                            "w-full flex items-center gap-1 px-2 py-1 lg:py-2 rounded-xl text-sm transition-all duration-200 group",
                            activeVaultId === vault.id
                              ? "bg-primary/10 text-primary border-2 border-primary"
                              : "hover:bg-sidebar-accent/50 text-sidebar-foreground border-2 border-transparent",
                            vaultKb.isFocused(index) && "ring-2 ring-ring ring-offset-1 ring-offset-background",
                            // Only highlight as a drop target for incoming papers — during a
                            // vault reorder, dnd-kit's own shift animation already shows position,
                            // so an identical border here would just add confusing extra highlights.
                            isOver && isDraggingPublication && "border-primary bg-primary/10",
                            // Marks the row currently being grabbed, independent of the
                            // active-vault border above — otherwise only a vault you also
                            // happen to be viewing would visibly indicate it's being dragged.
                            // Matches the drag ghost's purple treatment (bg + text + border).
                            isDragging && "opacity-40 bg-primary/10 text-primary border-primary/40"
                          )}
                        >
                          <button
                            type="button"
                            {...dragHandleProps.attributes}
                            {...dragHandleProps.listeners}
                            className="shrink-0 size-9 lg:size-6 -ml-1 flex items-center justify-center text-muted-foreground hover:text-sidebar-foreground cursor-grab active:cursor-grabbing touch-none"
                            aria-label={`Reorder ${vault.name}`}
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => {
                              navigate(`/vault/${vault.id}`);
                              onMobileClose();
                            }}
                            className="flex items-center gap-1.5 flex-1 min-w-0 min-h-10 lg:min-h-7"
                          >
                            {index < 9 && (
                              <kbd className="hidden lg:inline-flex items-center justify-center rounded border border-border/60 bg-background/60 font-mono text-muted-foreground text-[11px] min-w-[1rem] h-4 px-0.5 leading-none shadow-sm select-none shrink-0">
                                {index + 1}
                              </kbd>
                            )}
                            <div
                              className="w-3 h-3 rounded-md shrink-0 shadow-sm"
                              style={{ backgroundColor: vault.color ?? undefined }}
                            />
                            <span className="[overflow-wrap:anywhere] font-medium flex-1 min-w-0 text-left">{vault.name}</span>
                            {vault.visibility === 'public' ? (
                              <Globe className="w-3 h-3 text-muted-foreground shrink-0" />
                            ) : vault.visibility === 'protected' ? (
                              <Shield className="w-3 h-3 text-muted-foreground shrink-0" />
                            ) : (
                              <Lock className="w-3 h-3 text-muted-foreground shrink-0" />
                            )}
                          </button>

                          {onEditVault && (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`settings for ${vault.name}`}
                              className="size-10 lg:size-6 text-muted-foreground hover:text-primary"
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditVault(vault);
                              }}
                            >
                              <Settings className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      )}
                    </SortableVaultRow>
                  ))}
                </SortableContext>

                {hiddenOwnedVaultCount > 0 && (
                  <button
                    onClick={() => setShowAllOwnedVaults((prev) => !prev)}
                    className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-mono text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/50 transition-all duration-200"
                  >
                    {showAllOwnedVaults ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" />
                        show_less
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" />
                        +{hiddenOwnedVaultCount} more
                      </>
                    )}
                  </button>
                )}
                </div>
                )}

                {(!vaultsLoading || vaultRows.remembered) && (
                <button
                  onClick={() => {
                    onCreateVault();
                    onMobileClose();
                  }}
                  data-onboarding-target="new-vault"
                  className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm text-muted-foreground hover:text-sidebar-primary hover:bg-sidebar-accent/50 transition-all duration-200 border-2 border-dashed border-sidebar-border hover:border-sidebar-primary/50"
                >
                  <Plus className="w-4 h-4" />
                  <span className="font-mono">new_vault</span>
                </button>
                )}
              </div>
            )}
          </div>

          {/* Shared With Me Section */}
          {sharedVaults.length > 0 && (
            <div className="pt-2">
              <button
                aria-expanded={isSharedExpanded}
                onClick={() => toggleSidebarSection('sharedExpanded')}
                className="w-full flex items-center justify-between px-4 min-h-10 lg:min-h-0 py-2 text-xs font-bold tracking-wide text-muted-foreground hover:text-foreground transition-colors font-mono"
              >
                <span className="flex items-center gap-2">
                  <Share2 className="w-3.5 h-3.5" />
                  shared
                </span>
                {isSharedExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>

              {isSharedExpanded && (
                <div className="mt-2 space-y-1">
                  <SortableContext items={sharedVaultIds} strategy={verticalListSortingStrategy}>
                    {visibleSharedVaults.map((vault) => {
                      const isDroppable = droppableVaultIds ? droppableVaultIds.has(vault.id) : false;
                      return (
                        <SortableVaultRow key={vault.id} vaultId={vault.id} dragType="shared">
                          {({ ref, style, isOver, isDragging, dragHandleProps }) => (
                            <div
                              ref={ref}
                              style={style}
                              className={cn(
                                "w-full flex items-center gap-1 px-2 py-1 lg:py-2 rounded-xl text-sm transition-all duration-200 group",
                                activeVaultId === vault.id
                                  ? "bg-primary/10 text-primary border-2 border-primary"
                                  : "hover:bg-sidebar-accent/50 text-sidebar-foreground border-2 border-transparent",
                                // isDroppable gate: a viewer-role shared vault stays a valid
                                // reorder target (see SortableVaultRow) but must not look like
                                // it'll accept a paper drop it can't actually receive.
                                isOver && isDraggingPublication && isDroppable && "border-primary bg-primary/10",
                                isDragging && "opacity-40 bg-primary/10 text-primary border-primary/40"
                              )}
                            >
                              <button
                                type="button"
                                {...dragHandleProps.attributes}
                                {...dragHandleProps.listeners}
                                className="shrink-0 size-9 lg:size-6 -ml-1 flex items-center justify-center text-muted-foreground hover:text-sidebar-foreground cursor-grab active:cursor-grabbing touch-none"
                                aria-label={`Reorder ${vault.name}`}
                              >
                                <GripVertical className="w-3.5 h-3.5" />
                              </button>
                              <Link
                                to={`/vault/${vault.id}`}
                                onClick={() => {
                                  onMobileClose();
                                }}
                                className="flex items-center gap-1.5 flex-1 min-w-0 min-h-10 lg:min-h-7"
                              >
                                <div
                                  className="w-3 h-3 rounded-md shrink-0 shadow-sm"
                                  style={{ backgroundColor: vault.color || '#6366f1' }}
                                />
                                <span className="[overflow-wrap:anywhere] font-medium flex-1 min-w-0 text-left">{vault.name}</span>
                                <Share2 className="w-3 h-3 text-neon-blue shrink-0" />
                              </Link>
                            </div>
                          )}
                        </SortableVaultRow>
                      );
                    })}
                  </SortableContext>
                  {hiddenSharedVaultCount > 0 && (
                    <button
                      onClick={() => setShowAllSharedVaults((prev) => !prev)}
                      className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-mono text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/50 transition-all duration-200"
                    >
                      {showAllSharedVaults ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          show_less
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          +{hiddenSharedVaultCount} more
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Favorites Section */}
          {favoriteVaults.length > 0 && (
            <div className="pt-2">
              <button
                aria-expanded={isFavoritesExpanded}
                onClick={() => toggleSidebarSection('favoritesExpanded')}
                className="w-full flex items-center justify-between px-4 min-h-10 lg:min-h-0 py-2 text-xs font-bold tracking-wide text-muted-foreground hover:text-foreground transition-colors font-mono"
              >
                <span className="flex items-center gap-2">
                  <Heart className="w-3.5 h-3.5" />
                  favorites
                </span>
                {isFavoritesExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>

              {isFavoritesExpanded && (
                <div className="mt-2 space-y-1">
                  <DndContext
                    sensors={favoritesSensors}
                    onDragStart={handleFavoriteDragStart}
                    onDragEnd={handleFavoriteDragEnd}
                    onDragCancel={handleFavoriteDragCancel}
                  >
                    <SortableContext items={favoriteVaultIds} strategy={verticalListSortingStrategy}>
                      {visibleFavoriteVaults.map((vault) => {
                        const href = vault.public_slug
                          ? `/public/${vault.public_slug}`
                          : `/vault/${vault.id}`;
                        return (
                          <SortableVaultRow key={vault.id} vaultId={vault.id} dragType="favorite">
                            {({ ref, style, isDragging, dragHandleProps }) => (
                              <div
                                ref={ref}
                                style={style}
                                className={cn(
                                  "w-full flex items-center gap-1 px-2 py-1 lg:py-2 rounded-xl text-sm transition-all duration-200 group hover:bg-sidebar-accent/50 text-sidebar-foreground border-2 border-transparent",
                                  isDragging && "opacity-40 bg-primary/10 text-primary border-primary/40"
                                )}
                              >
                                <button
                                  type="button"
                                  {...dragHandleProps.attributes}
                                  {...dragHandleProps.listeners}
                                  className="shrink-0 size-9 lg:size-6 -ml-1 flex items-center justify-center text-muted-foreground hover:text-sidebar-foreground cursor-grab active:cursor-grabbing touch-none"
                                  aria-label={`Reorder ${vault.name}`}
                                >
                                  <GripVertical className="w-3.5 h-3.5" />
                                </button>
                                <Link
                                  to={href}
                                  onClick={onMobileClose}
                                  className="flex items-center gap-1.5 flex-1 min-w-0 min-h-10 lg:min-h-7"
                                >
                                  <div
                                    className="w-3 h-3 rounded-md shrink-0 shadow-sm"
                                    style={{ backgroundColor: vault.color || '#6366f1' }}
                                  />
                                  <span className="[overflow-wrap:anywhere] font-medium flex-1 min-w-0 text-left">{vault.name}</span>
                                  {vault.public_slug ? (
                                    <Globe className="w-3 h-3 text-muted-foreground shrink-0" />
                                  ) : (
                                    <Share2 className="w-3 h-3 text-muted-foreground shrink-0" />
                                  )}
                                </Link>
                              </div>
                            )}
                          </SortableVaultRow>
                        );
                      })}
                    </SortableContext>
                    <DragOverlay modifiers={[snapCenterToCursor]} style={{ width: 'fit-content' }}>
                      <VaultDragOverlayContent activeDrag={activeFavoriteDrag} />
                    </DragOverlay>
                  </DndContext>
                  {hiddenFavoriteVaultCount > 0 && (
                    <button
                      onClick={() => setShowAllFavoriteVaults((prev) => !prev)}
                      className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-mono text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/50 transition-all duration-200"
                    >
                      {showAllFavoriteVaults ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          show_less
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          +{hiddenFavoriteVaultCount} more
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Archived Section -- read-only, never drag-reordered */}
          {archivedVaults.length > 0 && (
            <div className="pt-2">
              <button
                aria-expanded={isArchivedExpanded}
                onClick={() => toggleSidebarSection('archivedExpanded')}
                className="w-full flex items-center justify-between px-4 min-h-10 lg:min-h-0 py-2 text-xs font-bold tracking-wide text-muted-foreground hover:text-foreground transition-colors font-mono"
              >
                <span className="flex items-center gap-2">
                  <Archive className="w-3.5 h-3.5" />
                  archived
                </span>
                {isArchivedExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>

              {isArchivedExpanded && (
                <div className="mt-2 space-y-1">
                  {visibleArchivedVaults.map((vault) => {
                    return (
                      <div
                        key={vault.id}
                        className={cn(
                          "w-full flex items-center gap-1 px-2 py-1 lg:py-2 rounded-xl text-sm transition-all duration-200 group",
                          activeVaultId === vault.id
                            ? "bg-primary/10 text-primary border-2 border-primary"
                            : "hover:bg-sidebar-accent/50 text-sidebar-foreground border-2 border-transparent"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            // Always the owner-management page, never the
                            // public-facing /public/:slug view even when the
                            // vault has a public_slug -- this is the owner's
                            // own sidebar, not a share link. Landing on the
                            // public page instead left archived vaults with
                            // no settings gear and no "o" shortcut, since
                            // that page mounts none of the owner keybinds.
                            navigate(`/vault/${vault.id}`);
                            onMobileClose();
                          }}
                          className="flex items-center gap-2 flex-1 min-w-0"
                        >
                          <div
                            className="w-3 h-3 rounded-md shrink-0 shadow-sm"
                            style={{ backgroundColor: vault.color || '#6366f1' }}
                          />
                          <span className="[overflow-wrap:anywhere] font-medium flex-1 min-w-0 text-left">{vault.name}</span>
                          {vault.visibility === 'public' ? (
                            <Globe className="w-3 h-3 text-muted-foreground shrink-0" />
                          ) : vault.visibility === 'protected' ? (
                            <Shield className="w-3 h-3 text-muted-foreground shrink-0" />
                          ) : (
                            <Lock className="w-3 h-3 text-muted-foreground shrink-0" />
                          )}
                          <Archive className="w-3 h-3 text-muted-foreground shrink-0" aria-label="archived" />
                        </button>

                        {onEditVault && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`settings for ${vault.name}`}
                            className="size-10 lg:size-6 text-muted-foreground hover:text-primary shrink-0"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditVault(vault);
                            }}
                          >
                            <Settings className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    );
                  })}
                  {hiddenArchivedVaultCount > 0 && (
                    <button
                      onClick={() => setShowAllArchivedVaults((prev) => !prev)}
                      className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-mono text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/50 transition-all duration-200"
                    >
                      {showAllArchivedVaults ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          show_less
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          +{hiddenArchivedVaultCount} more
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </nav>

        {/* User section */}
        <div className="shrink-0 border-t-2 border-sidebar-border">
          <div className="p-4">
            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 p-2 rounded-xl bg-sidebar-accent/50 mb-2" data-onboarding-target="user-controls">
              <ProfileAvatar name={avatarSeed({ display_name: profile?.display_name, username: profile?.username, email: user?.email })} avatarUrl={profile?.avatar_url} size={36} />
              <div>
                <p className="text-sm font-semibold truncate text-sidebar-foreground" title={profileName}>
                  {profileName}
                </p>
                <p className="text-xs text-muted-foreground truncate font-mono" title={profileHandle}>
                  {profileHandle}
                </p>
              </div>
              <div className="flex items-center [&>button]:size-9 lg:[&>button]:size-8">
                <ThemeToggle />
                <KeyboardShortcutsButton />
                {onEditProfile && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-primary"
                    aria-label="edit profile"
                    onClick={onEditProfile}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={openWhatsNew}
              className="w-full justify-start text-muted-foreground hover:text-sidebar-foreground hover:bg-sidebar-accent font-mono text-xs relative mb-1"
            >
              <Sparkles className="w-4 h-4 mr-2" />
              whats_new()
              {hasUnseen && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-primary" />
              )}
            </Button>
            {isMobileOpen && <BugReportButton inline />}
            <Button
              variant="ghost"
              size="sm"
              onClick={handleSignOut}
              className="w-full justify-start text-muted-foreground hover:text-sidebar-foreground hover:bg-sidebar-accent font-mono text-xs"
            >
              <LogOut className="w-4 h-4 mr-2" />
              sign_out()
            </Button>
          </div>

          {/* Footer */}
          <div className="px-4 pb-4 pt-2 border-t border-sidebar-border/50">
            <p className="text-xs text-muted-foreground text-center font-mono">
              {copyrightLine()}
            </p>
          </div>
        </div>
    </>
  );

  return (
    <>
      {isMobileOpen ? (
        <Sheet open onOpenChange={(open) => { if (!open) onMobileClose(); }}>
          <SheetContent
            side="left"
            aria-describedby={undefined}
            className="workspace-sidebar h-dvh w-[min(90vw,22rem)] overflow-y-auto overscroll-contain bg-sidebar p-0 pb-[env(safe-area-inset-bottom)] [&>button]:grid [&>button]:size-10 [&>button]:place-items-center"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (!document.querySelector('[role="dialog"][data-state="open"]')) {
                document.querySelector<HTMLButtonElement>('[data-mobile-menu]')?.focus({ preventScroll: true });
              }
            }}
          >
            <SheetTitle className="sr-only">navigation</SheetTitle>
            {content}
          </SheetContent>
        </Sheet>
      ) : (
        <aside className={cn('workspace-sidebar fixed inset-y-0 left-0 hidden flex-col overflow-hidden border-r border-sidebar-border bg-sidebar lg:flex motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]', collapsed ? 'w-20' : 'w-72')}>
          {showRail ? (
            <div className="flex h-full w-20 shrink-0 flex-col motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200">
            <SidebarRail
              navItems={navItems}
              ownedVaults={visibleOwnedVaults}
              sharedVaults={visibleSharedVaults}
              favoriteVaults={visibleFavoriteVaults}
              activeVaultId={activeVaultId}
              droppableVaultIds={droppableVaultIds}
              isDraggingPublication={isDraggingPublication}
              favoriteHref={(vault) => (vault.public_slug ? `/public/${vault.public_slug}` : `/vault/${vault.id}`)}
              onCreateVault={onCreateVault}
              onToggle={() => onToggleCollapsed?.()}
              toggleShortcut={getShortcut('global', 'unfoldSidebar').combo}
              profile={{ name: profileName, handle: profileHandle, seed: avatarSeed({ display_name: profile?.display_name, username: profile?.username, email: user?.email }), avatarUrl: profile?.avatar_url }}
              onEditProfile={onEditProfile}
              onWhatsNew={openWhatsNew}
              hasUnseenNews={hasUnseen}
              onSignOut={handleSignOut}
            />
            </div>
          ) : (
            <div className={cn('flex h-full w-72 shrink-0 flex-col motion-safe:transition-opacity motion-safe:duration-150', collapsed ? 'opacity-0' : 'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300')}>
              {content}
            </div>
          )}
        </aside>
      )}
    </>
  );
}
