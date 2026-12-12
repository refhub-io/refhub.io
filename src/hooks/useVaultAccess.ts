import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { supabase } from '../integrations/supabase/client';
import { logger } from '../lib/logger';
import { showError } from '../lib/toast';
import { Vault } from '../types/database';
import { getCacheOwner, onCacheOwnerChange, ownerTag } from '../lib/cacheOwner';
import { checkVaultAccess, ERROR_RESULT, LOADING_RESULT } from '../lib/vaultAccess';

interface UseVaultAccessOptions {
  enableRealtime?: boolean;
  /**
   * The vault, when the caller has already read it (the public page finds it by its slug). The
   * first check uses it instead of reading it again; refreshes read it afresh.
   */
  knownVault?: Vault | null;
}

/** The access query's key: access depends on who asks, so the signed-in user is part of it. */
export const vaultAccessKey = (owner: string | null, vaultId: string) => ['vault-access', ownerTag(owner), vaultId] as const;

/** Whether this user's access to the vault is already cached (a return visit skips the loader). */
export const hasCachedVaultAccess = (queryClient: QueryClient, vaultId: string): boolean =>
  queryClient.getQueryData(vaultAccessKey(getCacheOwner(), vaultId)) !== undefined;

let vaultAccessSubscriptionCounter = 0;
// The failures already reported, so several instances of one vault's check show one toast.
let lastToastedFailure = 0;

/**
 * What the signed-in user (or a signed-out visitor) may do with a vault, from a cached query
 * shared by every component asking about it (#265).
 * - A return visit shows the cached answer at once and checks again in the background.
 * - Another user, or another vault, starts from `loading`: no answer meant for someone or
 *   something else is shown meanwhile.
 * - A check that fails with no answer yet is an `error` (with a toast), never `denied`, and isn't
 *   cached; a failed background check keeps the answer shown.
 * - Changes to the vault, its shares or its access requests check again (realtime).
 */
export const useVaultAccess = (
  vaultSlug: string,
  { enableRealtime = true, knownVault = null }: UseVaultAccessOptions = {}
) => {
  const queryClient = useQueryClient();
  const owner = useSyncExternalStore(onCacheOwnerChange, getCacheOwner);
  const key = vaultAccessKey(owner, vaultSlug);
  const knownVaultRef = useRef(knownVault);
  knownVaultRef.current = knownVault;
  const subscriptionInstanceId = useRef(++vaultAccessSubscriptionCounter);

  const query = useQuery({
    queryKey: key,
    queryFn: () => {
      // The caller's copy of the vault, for the first check only.
      const first = queryClient.getQueryData(key) === undefined;
      return checkVaultAccess(vaultSlug, first ? knownVaultRef.current : null);
    },
    enabled: !!vaultSlug,
    // Show the cached answer, and check again on every visit; realtime covers the time between.
    staleTime: 0,
    // A failed check is reported at once; the user can retry.
    retry: false,
    // Never another user's or another vault's answer while this one loads.
    placeholderData: () => undefined,
  });

  const failed = query.isError && query.data === undefined && !query.isFetching;
  useEffect(() => {
    if (!query.error) return;
    logger.error('useVaultAccess', 'Error checking vault access:', query.error);
    if (query.data !== undefined || query.errorUpdatedAt === lastToastedFailure) return;
    lastToastedFailure = query.errorUpdatedAt;
    showError(
      'Could not check vault access',
      'refhub could not verify this vault right now. Try again.',
      { source: null },
    );
  }, [query.error, query.errorUpdatedAt, query.data]);

  const result = !vaultSlug
    ? { ...LOADING_RESULT, accessStatus: 'denied' as const, error: 'No vault slug provided' }
    : query.data ?? (failed ? ERROR_RESULT : LOADING_RESULT);

  const refetch = () => { void queryClient.invalidateQueries({ queryKey: key }); };

  // Changes to the vault, its shares or its access requests check again.
  const vaultId = result.vault?.id;
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  useEffect(() => {
    if (!enableRealtime || !vaultId) return;
    const topicSuffix = `${vaultId}-${subscriptionInstanceId.current}`;
    const onChange = () => refetchRef.current();
    const channels = [
      supabase.channel(`vault-${topicSuffix}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'vaults', filter: `id=eq.${vaultId}` }, onChange)
        .subscribe(),
      supabase.channel(`vault-shares-${topicSuffix}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'vault_shares', filter: `vault_id=eq.${vaultId}` }, onChange)
        .subscribe(),
      supabase.channel(`vault-requests-${topicSuffix}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'vault_access_requests', filter: `vault_id=eq.${vaultId}` }, onChange)
        .subscribe(),
    ];
    return () => {
      channels.forEach((channel) => { void supabase.removeChannel(channel); });
    };
  }, [enableRealtime, vaultId]);

  return {
    ...result,
    /** Check again. Every component showing this vault's access gets the new answer. */
    refresh: refetch,
    /** Check again in the background, keeping the answer shown meanwhile. */
    silentRefresh: refetch,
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
