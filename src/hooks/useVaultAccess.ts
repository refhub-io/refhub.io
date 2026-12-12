import { useEffect, useState, useRef } from 'react';
import { supabase } from '../integrations/supabase/client';
import { logger } from '../lib/logger';
import { showError } from '../lib/toast';
import { VaultVisibility, VaultRole } from '../types/vault-extensions';
import { Vault } from '../types/database';
import { getPageCache, setPageCache } from '../lib/pageCache';
import { getCacheOwner, onCacheOwnerChange, ownerTag } from '../lib/cacheOwner';

interface VaultAccessResult {
  canView: boolean;
  canEdit: boolean;
  isOwner: boolean;
  isArchived: boolean;
  permission: VaultRole | null;
  // 'error' means the check itself failed (network, timeout, backend), which says nothing
  // about access; 'denied' is only for a definite "no".
  accessStatus: 'granted' | 'denied' | 'pending' | 'requestable' | 'loading' | 'error';
  vault: Vault | null;
  userRole: VaultRole | null;
  error: string | null;
}

// Cache structure for vault access
interface VaultAccessCache {
  result: VaultAccessResult;
  userId?: string;
}

interface UseVaultAccessOptions {
  enableRealtime?: boolean;
  /**
   * The vault, when the caller has already read it (the public page finds it by its slug). The
   * first check uses it instead of reading it again; refreshes read it afresh.
   */
  knownVault?: Vault | null;
}

const LOADING_RESULT: VaultAccessResult = {
  canView: false,
  canEdit: false,
  isOwner: false,
  isArchived: false,
  permission: null,
  accessStatus: 'loading',
  vault: null,
  userRole: null,
  error: null,
};

let vaultAccessSubscriptionCounter = 0;

// Retry callbacks of every mounted instance, by vault, so a retry from one also re-runs a failed
// check in any other instance for the same vault.
const retryIfFailedByVault = new Map<string, Set<() => void>>();

export const useVaultAccess = (
  vaultSlug: string,
  { enableRealtime = true, knownVault = null }: UseVaultAccessOptions = {}
) => {
  const knownVaultRef = useRef(knownVault);
  knownVaultRef.current = knownVault;
  const checkedSlug = useRef<string | null>(null);
  // Check for cached data before initializing state
  const cacheKey = `vault-access-${vaultSlug}` as const;
  // Cached answers are scoped to the user they were given to.
  const cachedData = vaultSlug ? getPageCache<VaultAccessCache>(cacheKey, ownerTag(getCacheOwner())) : null;
  const hasCachedData = useRef(!!cachedData);
  const subscriptionInstanceId = useRef(++vaultAccessSubscriptionCounter);
  
  const [result, setResult] = useState<VaultAccessResult>(
    cachedData?.result || LOADING_RESULT
  );

  const [refreshKey, setRefreshKey] = useState(0);
  const [isSilentRefresh, setIsSilentRefresh] = useState(hasCachedData.current); // Start silent if cached

  const accessStatusRef = useRef(result.accessStatus);
  useEffect(() => {
    accessStatusRef.current = result.accessStatus;
  }, [result.accessStatus]);

  // Re-runs this instance's check only if it failed; one that succeeded is left alone.
  const retryIfFailed = useRef(() => {
    if (accessStatusRef.current !== 'error') return;
    setIsSilentRefresh(false);
    setRefreshKey(prev => prev + 1);
  });
  // Calls retryIfFailed on the other instances for this vault.
  const retryOtherInstances = useRef(() => {});

  useEffect(() => {
    if (!vaultSlug) return;
    const retry = retryIfFailed.current;
    const retries = retryIfFailedByVault.get(vaultSlug) ?? new Set<() => void>();
    retries.add(retry);
    retryIfFailedByVault.set(vaultSlug, retries);
    retryOtherInstances.current = () => {
      retries.forEach((other) => {
        if (other !== retry) other();
      });
    };
    return () => {
      retryOtherInstances.current = () => {};
      retries.delete(retry);
      if (retries.size === 0) retryIfFailedByVault.delete(vaultSlug);
    };
  }, [vaultSlug]);
  
  // Restore from cache when vaultSlug changes (for switching between vaults)
  useEffect(() => {
    if (!vaultSlug) return;
    
    const cached = getPageCache<VaultAccessCache>(cacheKey, ownerTag(getCacheOwner()));
    if (cached) {
      // Restore cached result immediately for instant UI update
      setResult(cached.result);
      setIsSilentRefresh(true); // Subsequent fetch should be silent
    } else {
      // No cache - reset to loading state with cleared data
      // This prevents showing old vault data while new vault loads
      setResult(LOADING_RESULT);
      setIsSilentRefresh(false);
    }
  }, [vaultSlug, cacheKey]);

  // Access depends on who's asking. When this tab's user changes (sign-in, sign-out, or a switch
  // made in another tab), the previous user's answer is dropped at once and the check runs again.
  useEffect(() => onCacheOwnerChange(() => {
    setResult(LOADING_RESULT);
    setIsSilentRefresh(false);
    setRefreshKey(prev => prev + 1);
  }), []);

  // Regular refresh - shows loading state (for initial load or when user explicitly wants loading feedback)
  const refresh = () => {
    setIsSilentRefresh(false);
    setRefreshKey(prev => prev + 1);
    retryOtherInstances.current();
  };

  // Silent refresh - updates data in background without showing loading state
  const silentRefresh = () => {
    setIsSilentRefresh(true);
    setRefreshKey(prev => prev + 1);
  };

  // Save to cache whenever access status is resolved to a stable outcome.
  // 'denied' is deliberately excluded: the catch-all below maps ANY
  // unexpected error (a transient query failure, a network hiccup) to
  // 'denied' with no way to distinguish that from a real denial — caching
  // it would let one bad fetch poison every later visit to this vault for
  // the rest of the session (this module-level cache survives client-side
  // navigation, not just this one hook instance), long after the actual
  // access check would have succeeded on retry.
  useEffect(() => {
    if (vaultSlug && (result.accessStatus === 'granted' || result.accessStatus === 'requestable' || result.accessStatus === 'pending')) {
      setPageCache<VaultAccessCache>(cacheKey, { result }, ownerTag(getCacheOwner()));
    }
  }, [vaultSlug, result, cacheKey]);

  useEffect(() => {
    let mounted = true;

    const checkAccess = async () => {
      if (!vaultSlug) {
        setResult(prev => ({
          ...prev,
          accessStatus: 'denied',
          error: 'No vault slug provided',
        }));
        return;
      }

      try {
        // Only show loading state if this is NOT a silent refresh
        if (!isSilentRefresh) {
          setResult(prev => ({ ...prev, accessStatus: 'loading', error: null }));
        }

        // Get current user. getUser() validates the session against the
        // server and throws AuthSessionMissingError when there's no session
        // at all — i.e. for every signed-out visitor — which would abort
        // this whole check before it ever looks at vault visibility.
        // getSession() reads the local session without that round trip and
        // returns null gracefully instead, matching every other
        // anonymous-safe auth check in this codebase (useAuth, pdfUpload,
        // bibtex, semanticScholar).
        const { data: { session }, error: userError } = await supabase.auth.getSession();
        if (userError) {
          throw userError;
        }
        const user = session?.user ?? null;

        let vaultData = null;
        let vaultNotFound = false;

        // The caller's copy, on the first check of this vault only.
        const firstCheck = checkedSlug.current !== vaultSlug;
        checkedSlug.current = vaultSlug;
        const known = firstCheck && knownVaultRef.current?.id === vaultSlug ? knownVaultRef.current : null;

        // Try to get the vault data directly
        // Due to RLS, this may fail for protected vaults without access
        const { data: vault, error } = known
          ? { data: known, error: null }
          : await supabase
            .from('vaults')
            .select('*')
            .eq('id', vaultSlug)
            .single();

        if (error) {
          // If we get an error, try to get basic metadata using the secure function
          // This only works for public/protected vaults and returns limited info
          if (error.code === 'PGRST116') {
            const { data: metadata, error: metadataError } = await supabase
              .rpc('get_vault_metadata', { vault_id: vaultSlug });

            // A genuine RPC failure (network, backend) is not the same as the RPC
            // succeeding but finding nothing (vault doesn't exist or is private).
            if (metadataError) throw metadataError;

            if (metadata && metadata.length > 0) {
              vaultData = metadata[0];
            } else {
              // Vault truly doesn't exist, is private, or the check above failed
              vaultNotFound = true;
            }
          } else {
            // Anything but "no rows" (network, timeout, backend) means we couldn't check.
            throw error;
          }
        } else {
          // Successfully retrieved vault data - vault exists
          vaultData = vault;
        }

        if (!mounted) return;

        // If vault was truly not found (private or doesn't exist), return denied
        if (vaultNotFound) {
          setResult(prev => ({
            ...prev,
            canView: false,
            canEdit: false,
            isOwner: false,
            isArchived: false,
            permission: null,
            accessStatus: 'denied',
            vault: null,
            userRole: null,
            error: null,
          }));
          return;
        }

        const isArchived = vaultData ? (vaultData as Vault).archived_at != null : false;

        // Check if user is owner (only if we have vault data). get_vault_metadata's
        // response never includes user_id (it only returns display metadata), so
        // vaultData.user_id is undefined whenever vaultData came from that RPC
        // fallback — comparing against a possibly-undefined user?.id without the
        // `!!user` guard would make an anonymous visitor (user null, so user?.id
        // is also undefined) match undefined === undefined and be treated as owner.
        if (vaultData) {
          const isOwner = !!user && user.id === vaultData.user_id;

          if (isOwner) {
            setResult(prev => ({
              ...prev,
              canView: true,
              canEdit: !isArchived,
              isOwner: true,
              isArchived,
              permission: 'owner' as const,
              accessStatus: 'granted' as const,
              vault: vaultData,
              userRole: 'owner' as const,
              error: null,
            }));
            return;
          }
        }

        // If no user, check if vault is public or protected (only if we have vault data)
        if (!user) {
          if (vaultData) {
            const canView = (vaultData as Vault).visibility === 'public';
            const isProtected = (vaultData as Vault).visibility === 'protected';

            setResult(prev => ({
              ...prev,
              canView, canEdit: false, isOwner: false, isArchived,
              permission: canView ? ('viewer' as const) : null,
              accessStatus: canView ? ('granted' as const) : isProtected ? ('requestable' as const) : ('denied' as const),
              vault: vaultData, userRole: null, error: null,
            }));
            return;
          } else {
            // If we don't have vault data and no user, we can't access it
            // But we shouldn't set an error yet - we should continue checking for access methods
            // We'll handle this case later in the flow
          }
        }

        // Check for shares and requests - we'll check these regardless of whether we have vault data
        let userRole: 'owner' | 'editor' | 'viewer' | null = null;
        let canView = false;
        let canEdit = false;
        let accessStatus: 'granted' | 'denied' | 'pending' | 'requestable' = 'denied';

        // Check for explicit share by user ID first
        let { data: share, error: shareError } = await supabase
          .from('vault_shares')
          .select('*')
          .eq('vault_id', vaultSlug)  // Use slug directly instead of vaultData.id
          .eq('shared_with_user_id', user?.id)
          .maybeSingle();  // Use maybeSingle to handle 0 or 1 results gracefully

        // If no share found by user ID, check by email
        if (!share && !shareError && user?.email) {
          const { data: emailShare, error: emailShareError } = await supabase
            .from('vault_shares')
            .select('*')
            .eq('vault_id', vaultSlug)  // Use slug directly
            .eq('shared_with_email', user.email)
            .maybeSingle();  // Use maybeSingle to handle 0 or 1 results gracefully

          share = emailShare;
          shareError = emailShareError;
        }

        if (shareError) throw shareError;
        if (!mounted) return;

        if (share && !shareError) {
          userRole = share.role;
          canView = true;
          canEdit = userRole === 'editor' || userRole === 'owner';
          accessStatus = 'granted';
        } else {
          // Check if user has requested access
          const { data: request, error: requestError } = await supabase
            .from('vault_access_requests')
            .select('status')
            .eq('vault_id', vaultSlug)  // Use slug directly
            .eq('requester_id', user?.id)
            .maybeSingle();  // Use maybeSingle - 0 rows is not an error
          if (requestError) throw requestError;

          if (!mounted) return;

          if (request && !requestError) {
            if (request.status === 'pending') {
              // A pending request (typically for an editor upgrade) only
              // blocks baseline viewing on a protected/private vault, where
              // there's no other way to see anything while waiting. On a
              // public vault, everyone can already view regardless of any
              // pending upgrade request — don't let this override that.
              if (vaultData && (vaultData as Vault).visibility === 'public') {
                canView = true;
                accessStatus = 'granted';
                userRole = 'viewer';
              } else {
                accessStatus = 'pending';
                // canView stays false for pending
              }
            } else if (request.status === 'approved') {
              canView = true;
              accessStatus = 'granted';
              userRole = 'viewer';
            }
            // For rejected status, fall through to visibility check
          }
          
          // If no share AND (no request OR rejected request), check visibility
          if (!canView && accessStatus !== 'pending') {
            if (vaultData) {
              const visibility = (vaultData as Vault).visibility as VaultVisibility;
              if (visibility === 'public') {
                canView = true;
                accessStatus = 'granted';
                userRole = 'viewer';
              } else if (visibility === 'protected') {
                // Protected vault - user can see metadata but NOT content
                canView = false;  // EXPLICITLY set to false
                accessStatus = 'requestable';
              } else {
                // Private vault
                canView = false;
                accessStatus = 'denied';
              }
            } else {
              // No vault data, no share, no request - vault doesn't exist or is private
              canView = false;
              accessStatus = 'denied';
            }
          }
        }

        canEdit = canEdit && !isArchived;
        const permission = canView ? (userRole || 'viewer') : null;

        setResult(prev => ({
          ...prev,
          canView,
          canEdit,
          isOwner: false,
          isArchived,
          permission: permission as 'owner' | 'editor' | 'viewer' | null,
          accessStatus,
          vault: vaultData,
          userRole,
          error: null, // Never set error - distinguish between vault existence and access rights
        }));

      } catch (error) {
        logger.error('useVaultAccess', 'Error checking vault access:', error);
        if (!mounted) return;
        // A failed background refresh keeps the current answer rather than locking the
        // user out of a vault they're already viewing.
        if (isSilentRefresh) return;
        // The check failed, which says nothing about access: report it as a retryable
        // error (never cached), not as denied.
        showError(
          'Could not check vault access',
          'refhub could not verify this vault right now. Try again.',
          { source: null },
        );
        setResult(prev => ({
          ...prev,
          canView: false,
          canEdit: false,
          isOwner: false,
          permission: null,
          userRole: null,
          accessStatus: 'error',
          error: 'Could not check vault access',
        }));
      }
    };

    checkAccess();

    return () => {
      mounted = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaultSlug, refreshKey]);

  // Set up realtime subscriptions for permission changes
  useEffect(() => {
    if (!enableRealtime || !result.vault?.id) return;

    const channels = [];
    const topicSuffix = `${result.vault.id}-${subscriptionInstanceId.current}`;

    // Subscribe to vault changes
    const vaultChannel = supabase
      .channel(`vault-${topicSuffix}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'vaults',
          filter: `id=eq.${result.vault.id}`,
        },
        () => {
          refresh();
        }
      )
      .subscribe();
    channels.push(vaultChannel);

    // Subscribe to share changes
    const sharesChannel = supabase
      .channel(`vault-shares-${topicSuffix}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'vault_shares',
          filter: `vault_id=eq.${result.vault.id}`,
        },
        () => {
          refresh();
        }
      )
      .subscribe();
    channels.push(sharesChannel);

    // Subscribe to access request changes
    const requestsChannel = supabase
      .channel(`vault-requests-${topicSuffix}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'vault_access_requests',
          filter: `vault_id=eq.${result.vault.id}`,
        },
        () => {
          refresh();
        }
      )
      .subscribe();
    channels.push(requestsChannel);

    return () => {
      channels.forEach(channel => {
        supabase.removeChannel(channel);
      });
    };
  }, [enableRealtime, result.vault?.id]);

  return {
    ...result,
    refresh,
    silentRefresh,
  };
};

// Helper function to request access to a protected vault
export const requestVaultAccess = async (
  vaultId: string,
  requesterId: string,
  note?: string,
  requestedRole: 'viewer' | 'editor' = 'viewer'
) => {
  // First, get the user's profile information to include in the request
  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, username')
    .eq('user_id', requesterId)
    .single();
  // Profiles don't expose email; the requester's own address is in their session.
  const { data: { session } } = await supabase.auth.getSession();
  const requesterEmail = session?.user?.id === requesterId ? session.user.email ?? null : null;

  const { data, error } = await supabase
    .from('vault_access_requests')
    .insert({
      vault_id: vaultId,
      requester_id: requesterId,
      requester_name: profile?.display_name || profile?.username,
      requester_email: requesterEmail,
      note,
      requested_role: requestedRole,
      status: 'pending',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any)
    .select()
    .single();

  return { data, error };
};
