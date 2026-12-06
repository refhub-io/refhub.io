import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { logger } from '@/lib/logger';
import { supabase } from '@/integrations/supabase/client';
import { Publication, Vault, Tag, PublicationTag } from '@/types/database';
import { formatTimeAgo } from '@/lib/utils';
import { publicVaultTagging } from '@/lib/vaultContent';
import { fetchVaultMeta, persistedVaultQuery } from '@/lib/vaultPaging';
import { usePagedVault } from '@/hooks/usePagedVault';
import { formatVaultPublication } from '@/lib/formatVaultPublication';
import { resolveLastUpdatedActivity } from '@/lib/vaultPublicationAttribution';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useVaults, useInvalidateVaults } from '@/hooks/useVaults';
import { useVaultFavorites } from '@/hooks/useVaultFavorites';
import { useVaultFork } from '@/hooks/useVaultFork';
import { useVaultAccess, requestVaultAccess } from '@/hooks/useVaultAccess';
import { getForkSourceHref, getForkSourceLabel, getVaultForkInfo, VaultForkInfo } from '@/lib/vaultFork';
import { SidebarDndBoundary } from '@/components/layout/SidebarDndBoundary';
import { PublicationList } from '@/components/publications/PublicationList';
import { usePublicColumns } from '@/hooks/usePublicColumns';
import { PublicVaultSectionsView } from '@/components/vaults/PublicVaultSectionsView';
import { useVaultSections } from '@/hooks/useVaultSections';
import { useVaultLifecycle } from '@/hooks/useVaultLifecycle';
import type { FilterField } from '@/types/filters';
import { PublicationViewDialog } from '@/components/publications/PublicationViewDialog';
import { CollectionAnalytics } from '@/components/publications/CollectionAnalytics';
import { ExportDialog } from '@/components/publications/ExportDialog';
import { VaultDialog } from '@/components/vaults/VaultDialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { BrandMark } from '@/components/branding/BrandMark';
import {
  ArrowLeft,
  Globe,
  Heart,
  GitFork,
  Clock,
  PencilLine,
  Archive,
  Quote,
} from 'lucide-react';
import VaultAccessBadge from '../components/vaults/VaultAccessBadge';
import VaultAbstractBlock from '../components/vaults/VaultAbstractBlock';
import { showToast } from '@/lib/toast';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

// Anonymous visitors get a public-appropriate subset of FilterBuilder's
// fields: drops `vault` (always exactly one vault on this page) and the
// owner's private/personal fields (`notes`, `reading_state`, `important`).
const PUBLIC_FILTERABLE_FIELDS: FilterField[] = ['title', 'authors', 'year', 'journal', 'tags', 'publication_type', 'doi'];

export default function PublicVault() {
  const { slug } = useParams();
  const { user } = useAuth();
  const { profile } = useProfile();
  const { ownedVaults: userVaults, sharedVaults } = useVaults();
  const invalidateVaults = useInvalidateVaults();
  const { isFavorite, toggleFavorite } = useVaultFavorites();
  const { forkVault } = useVaultFork();
  const navigate = useNavigate();
  const [vault, setVault] = useState<Vault | null>(null);
  const [vaultOwner, setVaultOwner] = useState<{ display_name: string | null; username: string | null } | null>(null);
  useDocumentTitle(vault?.name);
  const [lastUpdatedActivity, setLastUpdatedActivity] = useState<{
    profile: { display_name: string | null; username: string | null } | null;
    timestamp: string;
  } | null>(null);
  const [favoritesCount, setFavoritesCount] = useState(0);
  const [forkCount, setForkCount] = useState(0);
  // The vault's papers a page at a time (#295), and what needs them all (analytics, citing the
  // collection, a paper's related papers) loads the whole vault when opened.
  // The list starts in the sort and filters last chosen, as on the vault page.
  const [initialVaultQuery] = useState(persistedVaultQuery);
  const paged = usePagedVault(vault?.id ?? null, initialVaultQuery);
  const publications = paged.papers;
  const publicationTags = paged.tagLinks;
  const [tags, setTags] = useState<Tag[]>([]);
  // The curated view's papers: only those in a section, with their tag links.
  const [curated, setCurated] = useState<{ papers: Publication[]; tagLinks: PublicationTag[] }>({ papers: [], tagLinks: [] });
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [forking, setForking] = useState(false);
  const [forkInfo, setForkInfo] = useState<VaultForkInfo | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isVaultDialogOpen, setIsVaultDialogOpen] = useState(false);
  const [editingVault, setEditingVault] = useState<Vault | null>(null);
  const [viewingPublication, setViewingPublication] = useState<Publication | null>(null);
  const [isGraphOpen, setIsGraphOpen] = useState(false);
  const [exportPublications, setExportPublications] = useState<Publication[]>([]);
  const { canEdit, isOwner, permission } = useVaultAccess(vault?.id || '');
  const [hasPendingRequest, setHasPendingRequest] = useState(false);
  const [pendingRequestRole, setPendingRequestRole] = useState<'viewer' | 'editor' | null>(null);
  const [viewMode, setViewMode] = useState<'curated' | 'all_papers'>('curated');
  // The properties visitors see, shared by the curated and all_papers views (public defaults).
  const publicColumns = usePublicColumns('vault');
  const { sections } = useVaultSections(vault?.id ?? null);
  const hasSections = sections.length > 0;

  const tagMapFor = (links: PublicationTag[], papers: Publication[]) => {
    const byPaper: Record<string, string[]> = {};
    for (const link of links) {
      const id = link.vault_publication_id || link.publication_id;
      if (id) (byPaper[id] ??= []).push(link.tag_id);
    }
    return Object.fromEntries(papers.map((pub) => [pub.id, byPaper[pub.id] ?? []]));
  };
  const publicationTagsMap = useMemo(() => tagMapFor(publicationTags, publications), [publicationTags, publications]);
  const curatedTagsMap = useMemo(() => tagMapFor(curated.tagLinks, curated.papers), [curated]);
  // Each loaded paper's relation count, from the server with its page.
  const relationsCountMap = paged.relationCounts;

  // The whole vault, for analytics, citing the collection, and a viewed paper's related papers.
  const whole = paged.whole;
  const { ensureWholeVault } = paged;
  useEffect(() => {
    if (isGraphOpen || viewingPublication) void ensureWholeVault();
  }, [isGraphOpen, viewingPublication, ensureWholeVault]);
  const wholeRelations = useMemo(() => {
    if (!whole) return [];
    const ids = new Set(whole.publications.map((pub) => pub.id));
    return whole.publicationRelations.filter((rel) => ids.has(rel.publication_id) && ids.has(rel.related_publication_id));
  }, [whole]);
  // The analytics treemap's tags: the ones the vault's papers use, with their parents.
  const wholeTagging = useMemo(
    () => (whole ? publicVaultTagging({ publication_tags: whole.publicationTags, tags }, whole.publications.map((pub) => pub.id)) : null),
    [whole, tags],
  );

  // The curated view's papers: those in a section, with their tag links. Curated sections are
  // small by nature, so they come apart from all_papers' pages.
  const loadCurated = useCallback(async (vaultId: string) => {
    const { data, error } = await supabase.from('vault_publications').select('*').eq('vault_id', vaultId).not('section_id', 'is', null);
    if (error) {
      logger.error('PublicVaultSimple', 'Failed to load curated papers:', error);
      return;
    }
    const papers = (data ?? []).map((row) => formatVaultPublication(row as Parameters<typeof formatVaultPublication>[0]));
    const ids = papers.map((pub) => pub.id);
    const { data: links } = ids.length > 0
      ? await supabase.rpc('tag_links_for_papers', { p_vault_publication_ids: ids, p_publication_ids: [] })
      : { data: [] };
    setCurated({ papers, tagLinks: (links as PublicationTag[] | null) ?? [] });
  }, []);

  // Fetch public vault
  const fetchPublicVault = useCallback(async () => {
    if (!slug) return;
    
    setLoading(true);
    setNotFound(false);
    try {
      // First, try to find a public vault with this slug
      const { data: vaultData, error } = await supabase
        .from('vaults')
        .select('*')
        .eq('public_slug', slug)
        .eq('visibility', 'public')
        .maybeSingle();

      if (error) {
        logger.error('PublicVaultSimple', 'Error fetching vault:', error);
        setNotFound(true);
        return;
      }

      // If no public vault found, check if there's a protected/private vault with this slug
      // and redirect to the proper vault page
      if (!vaultData) {
        const { data: anyVault } = await supabase
          .from('vaults')
          .select('id, visibility')
          .eq('public_slug', slug)
          .maybeSingle();

        if (anyVault) {
          // Vault exists but is no longer public - redirect to the vault detail page
          // which will handle proper access control (show request access page for protected)
          navigate(`/vault/${anyVault.id}`, { replace: true });
          return;
        }
        
        setNotFound(true);
        return;
      }

      setVault(vaultData);

      // Fetch fork attribution (if this vault is itself a fork)
      getVaultForkInfo(vaultData.id).then(setForkInfo).catch(() => {});

      // Everything below depends only on the vault, so it's asked for at once: the owner, the
      // counts, the last update, the view count, and the vault's content in one call (#275).
      // The content used to come last, after six requests in a row, and then relations and tag
      // links 50 ids at a time: about 300 requests for a 2,500-paper vault.
      const [ownerRes, favsRes, forksRes, lastUpdatedRes, metaRes] = await Promise.all([
        supabase.from('profiles').select('display_name, username').eq('user_id', vaultData.user_id).maybeSingle(),
        supabase.from('vault_favorites').select('*', { count: 'exact', head: true }).eq('vault_id', vaultData.id),
        supabase.from('vault_forks').select('*', { count: 'exact', head: true }).eq('original_vault_id', vaultData.id),
        supabase
          .from('vault_publications')
          .select('updated_by, created_by, updated_at, created_at')
          .eq('vault_id', vaultData.id)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        // The vault's tags; its papers load a page at a time (usePagedVault, #295).
        fetchVaultMeta(supabase, vaultData.id).then(
          (meta) => ({ meta, error: null }),
          (error: unknown) => ({ meta: null, error }),
        ),
        supabase.rpc('increment_vault_views', { vault_uuid: vaultData.id }),
      ]);
      setVaultOwner(ownerRes.data);
      setFavoritesCount(favsRes.count || 0);
      setForkCount(forksRes.count || 0);

      const lastUpdated = resolveLastUpdatedActivity(lastUpdatedRes.data, vaultData.updated_at);
      // Who made the last update is decorative, so the papers don't wait for the name.
      if (lastUpdated.actorId) {
        void supabase
          .from('profiles')
          .select('display_name, username')
          .eq('user_id', lastUpdated.actorId)
          .maybeSingle()
          .then(({ data: updaterProfile }) => setLastUpdatedActivity({ profile: updaterProfile, timestamp: lastUpdated.timestamp }));
      } else {
        setLastUpdatedActivity({ profile: null, timestamp: lastUpdated.timestamp });
      }

      // This read-only page still shows the vault if its tags fail to load, but logs why.
      if (metaRes.error) logger.error('PublicVaultSimple', 'Failed to load vault tags:', metaRes.error);
      // The vault's own tags; a signed-in visitor's personal tags don't belong here.
      setTags((metaRes.meta?.tags ?? []).filter((tag) => tag.vault_id === vaultData.id));
      void loadCurated(vaultData.id);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [slug, navigate, loadCurated]);

  useEffect(() => {
    fetchPublicVault();
  }, [fetchPublicVault]);

  useEffect(() => {
    if (!user || !vault) return;
    const checkPendingRequest = async () => {
      const { data: existingRequest } = await supabase
        .from('vault_access_requests')
        .select('id, status, requested_role')
        .eq('vault_id', vault.id)
        .eq('requester_id', user.id)
        .in('status', ['pending', 'approved'])
        .maybeSingle();

      if (existingRequest?.status === 'pending') {
        setHasPendingRequest(true);
        setPendingRequestRole(existingRequest.requested_role === 'editor' ? 'editor' : 'viewer');
      } else {
        setHasPendingRequest(false);
        setPendingRequestRole(null);
      }
    };
    checkPendingRequest();
  }, [user, vault]);

  const handleFavorite = async () => {
    if (!user) {
      showToast({
        title: 'sign_in_required',
        description: 'Please sign in to favorite this vault.',
        severity: 'error',
      });
      return;
    }
    if (!vault) return;
    
    const wasFavorited = isFavorite(vault.id);
    const success = await toggleFavorite(vault.id);
    if (success) {
      // Update count immediately
      setFavoritesCount(prev => wasFavorited ? Math.max(0, prev - 1) : prev + 1);
      showToast({
        title: wasFavorited ? 'removed_from_favorites' : 'added_to_favorites ❤️',
      });
    }
  };

  const handleFork = async () => {
    if (!user) {
      showToast({
        title: 'sign_in_required',
        description: 'Please sign in to fork this vault.',
        severity: 'error',
      });
      return;
    }
    if (!vault || forking) return; // Prevent double-clicks
    
    setForking(true);
    try {
      const newVaultId = await forkVault(vault);
      if (newVaultId) {
        void invalidateVaults();
        navigate(`/vault/${newVaultId}`);
      }
    } finally {
      setForking(false);
    }
  };

  const { updateVault } = useVaultLifecycle();
  // Throws on failure, after a toast, so VaultDialog stays open.
  const handleSaveVault = async (data: Partial<Vault>) => {
    if (!editingVault) return;
    return updateVault(editingVault.id, data);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex">
        {user && (
          <SidebarDndBoundary
            vaults={userVaults}
            sharedVaults={sharedVaults}
            selectedVaultId={null}
            onSelectVault={(vaultId) => (vaultId ? navigate(`/vault/${vaultId}`) : navigate('/dashboard'))}
            onCreateVault={() => navigate('/dashboard?createVault=1')}
            onEditVault={(vault) => {
              setEditingVault(vault);
              setIsVaultDialogOpen(true);
            }}
            isMobileOpen={isMobileSidebarOpen}
            onMobileClose={() => setIsMobileSidebarOpen(false)}
            profile={profile}
            onEditProfile={() => navigate('/profile-edit')}
          />
        )}

        <div className={`flex-1 ${user ? 'lg:pl-72' : ''} min-w-0 flex items-center justify-center`}>
          <div className="flex flex-col items-center gap-4">
            <BrandMark className="h-16 w-16 rounded-2xl shadow-lg animate-glow-pulse" />
            <p className="text-muted-foreground font-mono text-sm">// loading public vault...</p>
          </div>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="min-h-screen bg-background flex">
        {user && (
          <SidebarDndBoundary
            vaults={userVaults}
            sharedVaults={sharedVaults}
            selectedVaultId={null}
            onSelectVault={(vaultId) => (vaultId ? navigate(`/vault/${vaultId}`) : navigate('/dashboard'))}
            onCreateVault={() => navigate('/dashboard?createVault=1')}
            onEditVault={(vault) => {
              setEditingVault(vault);
              setIsVaultDialogOpen(true);
            }}
            isMobileOpen={isMobileSidebarOpen}
            onMobileClose={() => setIsMobileSidebarOpen(false)}
            profile={profile}
            onEditProfile={() => navigate('/profile-edit')}
          />
        )}
        
        <div className={`flex-1 ${user ? 'lg:pl-72' : ''} min-w-0 flex items-center justify-center`}>
          <div className="text-center space-y-6 p-8">
            <div className="w-20 h-20 rounded-2xl bg-gradient-primary flex items-center justify-center mx-auto shadow-lg">
              <Globe className="w-10 h-10 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold mb-2 font-mono">vault_not_found</h1>
              <p className="text-muted-foreground font-mono text-sm">// no_public_vault_matches_this_slug</p>
            </div>
            <Link to="/">
              <Button variant="outline" className="font-mono mt-4">
                <ArrowLeft className="w-4 h-4 mr-2" />
                back_to_home
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex">
      {user ? (
        <SidebarDndBoundary
          vaults={userVaults}
          sharedVaults={sharedVaults}
          selectedVaultId={null}
          onSelectVault={(vaultId) => {
            if (vaultId) {
              navigate(`/vault/${vaultId}`);
            } else {
              navigate('/dashboard');
            }
          }}
          onCreateVault={() => navigate('/dashboard?createVault=1')}
          onEditVault={(vault) => {
            setEditingVault(vault);
            setIsVaultDialogOpen(true);
          }}
          isMobileOpen={isMobileSidebarOpen}
          onMobileClose={() => setIsMobileSidebarOpen(false)}
          profile={profile}
          onEditProfile={() => navigate('/profile-edit')}
        />
      ) : (
        // Show logo only for non-logged in users
        <div className="fixed top-0 left-0 right-0 z-50 border-b-2 border-border bg-card/50 backdrop-blur-xl">
          <div className="px-4 py-4 flex items-center justify-between">
            <Link to="/" className="flex items-center gap-3 hover:opacity-80 transition-opacity">
              <BrandMark className="h-10 w-10 shrink-0 rounded-xl shadow-lg" />
              <span className="font-bold text-lg">
                <span className="text-gradient">refhub</span>
                <span className="text-foreground/60">.io</span>
              </span>
            </Link>
            <Badge variant="neon" className="gap-1 font-mono">
              <Globe className="w-3 h-3" />
              public_vault
            </Badge>
          </div>
        </div>
      )}

      <div className={`flex-1 ${user ? 'lg:pl-72' : 'pt-20'} min-w-0`}>
        {/* Header with vault info and actions */}
        {vault && (
          <div
            className="border-b-2 bg-card/50 backdrop-blur-xl sticky top-0 z-30"
            style={{ borderBottomColor: vault.color, boxShadow: `0 1px 24px -4px ${vault.color}66` }}
          >
            <div className="px-4 py-3">
              {/* flex-wrap: the action-button group (now up to 4 icons with
                  cite_collection added) and the badge group both need real
                  room. Forcing them onto one line via shrink-0 on the button
                  group pushed the badges into an increasingly narrow, wrapped
                  column and left the two groups fighting for vertical
                  alignment on mobile — letting the whole row wrap gives the
                  button group its own line instead. */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <Badge variant="secondary" className="gap-1 font-mono text-xs shrink-0">
                    <Globe className="w-3 h-3" />
                    public
                  </Badge>
                  <VaultAccessBadge permission={permission} />
                  {vault.archived_at && (
                    <Badge variant="outline" className="gap-1 font-mono text-xs shrink-0 text-muted-foreground">
                      <Archive className="w-3 h-3" />
                      archived
                    </Badge>
                  )}
                  {/* Attribution badge — shown when this vault was itself forked */}
                  {forkInfo?.forkedFrom && (
                    <Badge variant="outline" className="gap-1 font-mono text-xs shrink-0 text-muted-foreground">
                      <GitFork className="w-3 h-3" />
                      <Link
                        to={getForkSourceHref(forkInfo.forkedFrom)}
                        className="hover:text-foreground transition-colors"
                      >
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
                  <span className="flex items-center gap-1 text-xs text-muted-foreground font-mono">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {lastUpdatedActivity?.profile
                        ? `${lastUpdatedActivity.profile.display_name || lastUpdatedActivity.profile.username || 'someone'}.last_update() // ${formatTimeAgo(lastUpdatedActivity.timestamp)}`
                        : `last_sync() // ${formatTimeAgo(lastUpdatedActivity?.timestamp || vault.updated_at)}`
                      }
                    </span>
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {/* Cite/export the whole collection — visible to every visitor,
                      signed in or not, unlike favorite/fork/collaborate below.
                      Opens the same ExportDialog used for per-paper/selection
                      export, just pre-loaded with every paper in the vault. */}
                  {paged.total > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      // Every paper, not only the loaded ones: the whole vault loads first.
                      onClick={() => { void ensureWholeVault().then((loaded) => { if (loaded) setExportPublications(loaded.publications); }); }}
                      className="font-mono h-8"
                    >
                      <Quote className="w-4 h-4" />
                      <span className="ml-2 hidden md:inline">cite_collection</span>
                    </Button>
                  )}

                  {/* Fork count badge — always visible */}
                  {forkCount > 0 && (
                    <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground font-mono border border-input rounded-md px-3 h-8">
                      <GitFork className="w-3.5 h-3.5" />
                      <span>{forkCount}_forks</span>
                    </div>
                  )}

                  {/* Stats for owner view */}
                  {user && vault.user_id === user.id ? (
                    <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground font-mono border border-input rounded-md px-3 h-8">
                      <Heart className="w-3.5 h-3.5" />
                      <span>{favoritesCount}</span>
                    </div>
                  ) : (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleFavorite}
                        className={`font-mono h-8 ${vault && isFavorite(vault.id) ? 'text-rose-500 border-rose-500/30' : ''}`}
                      >
                        <Heart className={`w-4 h-4 ${vault && isFavorite(vault.id) ? 'fill-rose-500' : ''}`} />
                        <span className="ml-2 hidden md:inline">{vault && isFavorite(vault.id) ? 'favorited' : 'favorite'}</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleFork}
                        disabled={forking}
                        className="font-mono h-8"
                      >
                        <GitFork className="w-4 h-4" />
                        <span className="ml-2 hidden md:inline">
                          {forking ? 'forking...' : 'fork'}
                        </span>
                      </Button>
                      {user && !isOwner && !canEdit && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={hasPendingRequest && pendingRequestRole === 'editor'}
                          className="font-mono h-8"
                          title="Collaborate on this vault"
                          onClick={async () => {
                            try {
                              const { data: existingRequest } = await supabase
                                .from('vault_access_requests')
                                .select('id, status, requested_role')
                                .eq('vault_id', vault.id)
                                .eq('requester_id', user.id)
                                .in('status', ['pending', 'approved'])
                                .maybeSingle();

                              if (existingRequest?.status === 'pending') {
                                setHasPendingRequest(true);
                                setPendingRequestRole(existingRequest.requested_role === 'editor' ? 'editor' : 'viewer');
                                showToast({
                                  title: 'Request already pending',
                                  description: existingRequest.requested_role === 'editor'
                                    ? 'Your edit access request is pending approval.'
                                    : 'You already have an access request pending approval.',
                                  source: null,
                                });
                                return;
                              }

                              if (existingRequest?.status === 'approved') {
                                showToast({ title: 'Access approved', description: 'You already have approved access.', source: null });
                                return;
                              }

                              const result = await requestVaultAccess(vault.id, user.id, 'Requesting edit access to this public vault.', 'editor');
                              if (result.error) throw result.error;

                              setHasPendingRequest(true);
                              setPendingRequestRole('editor');
                              showToast({
                                title: 'Edit access requested',
                                description: 'The vault owner has been notified.',
                                source: null,
                              });
                            } catch (error) {
                              showToast({
                                title: 'Error',
                                description: (error as Error).message,
                                severity: 'error',
                                source: null,
                              });
                            }
                          }}
                        >
                          <PencilLine className="w-4 h-4" />
                          <span className="ml-2 hidden md:inline">
                            {hasPendingRequest && pendingRequestRole === 'editor' ? 'collab requested' : 'collaborate'}
                          </span>
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="mt-2">
                <VaultAbstractBlock abstract={vault.abstract} description={vault.description} />
              </div>
            </div>
          </div>
        )}

        {vault && hasSections && (
          <div className="flex items-center gap-2 px-4 py-4">
            <button
              type="button"
              onClick={() => setViewMode('curated')}
              className={`inline-flex items-center leading-none text-xs font-mono px-3 py-1.5 rounded-full border transition-colors ${viewMode === 'curated' ? 'bg-primary/20 border-primary/50 text-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}
            >
              curated
            </button>
            <button
              type="button"
              onClick={() => setViewMode('all_papers')}
              className={`inline-flex items-center leading-none text-xs font-mono px-3 py-1.5 rounded-full border transition-colors ${viewMode === 'all_papers' ? 'bg-primary/20 border-primary/50 text-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}
            >
              all_papers
            </button>
          </div>
        )}

        {vault && hasSections && viewMode === 'curated' && (
          <PublicVaultSectionsView
            vault={vault}
            sections={sections}
            publications={curated.papers}
            tags={tags}
            publicationTagsMap={curatedTagsMap}
            columns={publicColumns}
            vaultOwnerName={vaultOwner?.display_name || vaultOwner?.username || undefined}
            onOpenPublication={(pub) => setViewingPublication(pub)}
            onExportBibtex={(pub) => setExportPublications([pub])}
            onOpenGraph={() => setIsGraphOpen(true)}
            onMobileMenuOpen={() => setIsMobileSidebarOpen(true)}
            onVaultUpdate={() => {}}
          />
        )}

        {/* PublicationList - READ-ONLY mode */}
        {vault && (!hasSections || viewMode === 'all_papers') && (
          <PublicationList
            publications={publications}
            paged={paged.source}
            tags={tags}
            vaults={[vault]}
            vaultOwnerName={vaultOwner?.display_name || vaultOwner?.username || undefined}
            publicationTagsMap={publicationTagsMap}
            relationsCountMap={relationsCountMap}
            selectedVault={vault}
            onOpenPublication={(pub) => setViewingPublication(pub)}
            onOpenGraph={() => setIsGraphOpen(true)}
            publicationActionLabel="view"
            onExportBibtex={(pubs) => {
              if (pubs.length > 0) {
                setExportPublications(pubs);
              }
            }}
            onMobileMenuOpen={() => setIsMobileSidebarOpen(true)}
            onVaultUpdate={() => {}}
            filterableFields={PUBLIC_FILTERABLE_FIELDS}
            columns={publicColumns}
          />
        )}

        <PublicationViewDialog
          open={!!viewingPublication}
          onOpenChange={(open) => {
            if (!open) {
              setViewingPublication(null);
            }
          }}
          publication={viewingPublication}
          tags={viewingPublication ? tags.filter((tag) => {
            const publicationTagIds = [...publicationTags, ...curated.tagLinks, ...(whole?.publicationTags ?? [])]
              .filter((pt) => (pt.vault_publication_id || pt.publication_id) === viewingPublication.id)
              .map((pt) => pt.tag_id);
            return publicationTagIds.includes(tag.id);
          }) : []}
          allTags={tags}
          publications={whole?.publications ?? publications}
          relations={wholeRelations}
          onEdit={canEdit && vault ? (publication) => {
            setViewingPublication(null);
            navigate(`/vault/${vault.id}`, {
              state: { publicationIdToEdit: publication.id },
            });
          } : undefined}
          onExport={(publication) => setExportPublications([publication])}
        />

        <ExportDialog
          open={exportPublications.length > 0}
          onOpenChange={(open) => {
            if (!open) {
              setExportPublications([]);
            }
          }}
          publications={exportPublications}
          vaultName={vault?.name}
          tags={tags}
          publicationTags={whole?.publicationTags ?? [...publicationTags, ...curated.tagLinks]}
        />

        <VaultDialog
          open={isVaultDialogOpen}
          onOpenChange={setIsVaultDialogOpen}
          vault={editingVault}
          onSave={handleSaveVault}
          onUpdate={() => {}}
          onPublicationsChange={(next) => setCurated((prev) => ({ ...prev, papers: next.filter((pub) => pub.section_id != null) }))}
        />

        <CollectionAnalytics
          open={isGraphOpen && whole != null}
          onOpenChange={setIsGraphOpen}
          publications={whole?.publications ?? []}
          relations={wholeRelations}
          tags={wholeTagging?.tags ?? tags}
          publicationTags={wholeTagging?.publicationTags ?? []}
          onSelectPublication={(publication) => setViewingPublication(publication)}
        />
      </div>
    </div>
  );
}
