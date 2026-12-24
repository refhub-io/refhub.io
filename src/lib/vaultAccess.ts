// What the signed-in user (or a signed-out visitor) may do with a vault: the check behind
// useVaultAccess, as a plain function for a cached query (#265). It throws when it couldn't check
// (network, backend), which is never the same as being denied.
import { supabase } from '@/integrations/supabase/client';
import type { VaultRole, VaultVisibility } from '@/types/vault-extensions';
import type { Vault } from '@/types/database';
import { fromJson } from '@/lib/json';

export interface VaultAccessResult {
  canView: boolean;
  canEdit: boolean;
  isOwner: boolean;
  isArchived: boolean;
  permission: VaultRole | null;
  accessStatus: 'granted' | 'denied' | 'pending' | 'requestable' | 'loading' | 'error';
  vault: Vault | null;
  userRole: VaultRole | null;
  error: string | null;
}

export const LOADING_RESULT: VaultAccessResult = {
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

export const ERROR_RESULT: VaultAccessResult = {
  ...LOADING_RESULT,
  accessStatus: 'error',
  error: 'Could not check vault access',
};

const DENIED: VaultAccessResult = { ...LOADING_RESULT, accessStatus: 'denied' };

/**
 * The access check. `knownVault`, when it's this vault, stands in for reading the vault row (the
 * public page has already read it by its slug).
 */
export async function checkVaultAccess(vaultId: string, knownVault: Vault | null = null): Promise<VaultAccessResult> {
  if (!vaultId) return { ...DENIED, error: 'No vault slug provided' };

  // getUser() validates the session against the server and throws AuthSessionMissingError when
  // there's no session at all, i.e. for every signed-out visitor, which would abort this whole
  // check before it ever looks at vault visibility. getSession() reads the local session without
  // that round trip and returns null gracefully instead, matching every other anonymous-safe auth
  // check in this codebase (useAuth, pdfUpload, bibtex, semanticScholar).
  const { data: { session }, error: userError } = await supabase.auth.getSession();
  if (userError) throw userError;
  const user = session?.user ?? null;

  let vaultData: Vault | null = null;

  // Read the vault directly. Row-level security hides a protected vault from someone without
  // access, and PostgREST reports that as "no rows" (PGRST116), same as a vault that doesn't exist.
  const { data: vault, error } = knownVault && knownVault.id === vaultId
    ? { data: knownVault, error: null }
    : await supabase.from('vaults').select('*').eq('id', vaultId).single();

  if (error) {
    // Anything but "no rows" (network, timeout, backend) means we couldn't check.
    if (error.code !== 'PGRST116') throw error;
    // The secure function returns limited metadata for public and protected vaults only.
    const { data: metadata, error: metadataError } = await supabase.rpc('get_vault_metadata', { vault_id: vaultId });
    // A genuine RPC failure is not the same as the RPC succeeding but finding nothing.
    if (metadataError) throw metadataError;
    // Nothing: the vault doesn't exist, or is private.
    if (!metadata || metadata.length === 0) return DENIED;
    vaultData = fromJson<Vault>(metadata[0]);
  } else {
    vaultData = vault as Vault;
  }

  const isArchived = vaultData ? vaultData.archived_at != null : false;

  // get_vault_metadata's response never includes user_id, so vaultData.user_id is undefined
  // whenever vaultData came from that fallback. Without the `!!user` guard, an anonymous visitor
  // (user?.id also undefined) would match undefined === undefined and be treated as owner.
  if (vaultData && !!user && user.id === vaultData.user_id) {
    return {
      canView: true, canEdit: !isArchived, isOwner: true, isArchived, permission: 'owner',
      accessStatus: 'granted', vault: vaultData, userRole: 'owner', error: null,
    };
  }

  // Signed out: the vault's visibility decides.
  if (!user && vaultData) {
    const canView = vaultData.visibility === 'public';
    const isProtected = vaultData.visibility === 'protected';
    return {
      canView, canEdit: false, isOwner: false, isArchived,
      permission: canView ? 'viewer' : null,
      accessStatus: canView ? 'granted' : isProtected ? 'requestable' : 'denied',
      vault: vaultData, userRole: null, error: null,
    };
  }

  // Shares and requests, whether or not we have the vault's data.
  let userRole: VaultRole | null = null;
  let canView = false;
  let canEdit = false;
  let accessStatus: 'granted' | 'denied' | 'pending' | 'requestable' = 'denied';

  // An explicit share by user id first, then by email.
  let { data: share, error: shareError } = await supabase
    .from('vault_shares')
    .select('*')
    .eq('vault_id', vaultId)
    .eq('shared_with_user_id', user?.id as string)
    .maybeSingle();
  if (!share && !shareError && user?.email) {
    const byEmail = await supabase
      .from('vault_shares')
      .select('*')
      .eq('vault_id', vaultId)
      .eq('shared_with_email', user.email)
      .maybeSingle();
    share = byEmail.data;
    shareError = byEmail.error;
  }
  if (shareError) throw shareError;

  if (share) {
    userRole = share.role;
    canView = true;
    canEdit = userRole === 'editor' || userRole === 'owner';
    accessStatus = 'granted';
  } else {
    const { data: request, error: requestError } = await supabase
      .from('vault_access_requests')
      .select('status')
      .eq('vault_id', vaultId)
      .eq('requester_id', user?.id as string)
      .maybeSingle();
    if (requestError) throw requestError;

    if (request?.status === 'pending') {
      // A pending request (typically for an editor upgrade) only blocks baseline viewing on a
      // protected or private vault, where there's no other way to see anything while waiting. On a
      // public vault, everyone can already view regardless of a pending upgrade request.
      if (vaultData?.visibility === 'public') {
        canView = true;
        accessStatus = 'granted';
        userRole = 'viewer';
      } else {
        accessStatus = 'pending';
      }
    }
    // An approved or rejected request falls through to the visibility check. Approving a request
    // adds a share, and access comes from the share: row-level security reads papers through
    // shares, not requests, so an approved request without one (the share was removed) gave a
    // vault page with no papers in it.

    if (!canView && accessStatus !== 'pending') {
      const visibility = vaultData?.visibility as VaultVisibility | undefined;
      if (visibility === 'public') {
        canView = true;
        accessStatus = 'granted';
        userRole = 'viewer';
      } else if (visibility === 'protected') {
        // Protected: the metadata, but not the content.
        canView = false;
        accessStatus = 'requestable';
      } else {
        // Private, or no vault data, no share and no request.
        canView = false;
        accessStatus = 'denied';
      }
    }
  }

  canEdit = canEdit && !isArchived;
  return {
    canView,
    canEdit,
    isOwner: false,
    isArchived,
    permission: canView ? (userRole || 'viewer') : null,
    accessStatus,
    vault: vaultData,
    userRole,
    // Never an error here: a vault's existence and the user's rights to it are told apart above.
    error: null,
  };
}
