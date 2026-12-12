import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import { showToast } from '@/lib/toast';
import { requestVaultAccess } from '@/hooks/useVaultAccess';
import type { Vault } from '@/types/database';

export type RequestedRole = 'viewer' | 'editor';

/**
 * The signed-in user's access request for a vault (#266, from VaultDetail): whether one is
 * pending and for which role, and asking for access. An approved request checks access again
 * (`refresh`), once per request.
 */
export function useVaultAccessRequest(user: User | null, vaultId: string | undefined, vault: Vault | null, refresh: () => void) {
  const [hasPendingRequest, setHasPendingRequest] = useState(false);
  const [pendingRequestRole, setPendingRequestRole] = useState<RequestedRole | null>(null);
  const processedApprovedRequestRef = useRef<string | null>(null);
  const lastCheckedVaultIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!user || !vaultId) {
      setHasPendingRequest(false);
      processedApprovedRequestRef.current = null;
      lastCheckedVaultIdRef.current = null;
      return;
    }
    // Only when the route's vault, or the loaded vault, changes.
    const requestCheckKey = `${vaultId}:${vault?.id || 'loading'}`;
    if (lastCheckedVaultIdRef.current === requestCheckKey) return;
    lastCheckedVaultIdRef.current = requestCheckKey;
    if (!vault) return;

    void (async () => {
      const { data: existingRequest } = await supabase
        .from('vault_access_requests')
        .select('id, status, requested_role')
        .eq('vault_id', vault.id)
        .eq('requester_id', user.id)
        .in('status', ['pending', 'approved'])
        .maybeSingle();

      // An approval is acted on once per request.
      if (existingRequest?.status === 'approved' && existingRequest.id !== processedApprovedRequestRef.current) {
        setHasPendingRequest(false);
        processedApprovedRequestRef.current = existingRequest.id;
        refresh();
      } else if (existingRequest?.status === 'pending') {
        setHasPendingRequest(true);
        setPendingRequestRole(existingRequest.requested_role === 'editor' ? 'editor' : 'viewer');
      } else {
        setHasPendingRequest(false);
        setPendingRequestRole(null);
      }
    })();
  }, [user, vaultId, vault, refresh]);

  /** Asks the owner for `role` access, unless a request is already pending or approved. Signed in only. */
  const requestAccess = useCallback(async (role: RequestedRole) => {
    if (!user || !vault) return;
    const editor = role === 'editor';
    // The edit request's button is in the header, so its toasts aren't anchored to it.
    const anchor = editor ? { source: null } : {};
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
          description: editor && existingRequest.requested_role !== 'editor'
            ? 'You already have an access request pending approval.'
            : existingRequest.requested_role === 'editor'
              ? 'Your edit access request is pending approval.'
              : 'Your access request is pending approval.',
          ...anchor,
        });
        return;
      }
      if (existingRequest?.status === 'approved') {
        showToast({ title: 'Access approved', description: 'Refreshing...', ...anchor });
        refresh();
        return;
      }

      const result = await requestVaultAccess(vault.id, user.id, editor ? 'Requesting edit access to this public vault.' : '', role);
      if (result.error) throw result.error;

      setHasPendingRequest(true);
      setPendingRequestRole(role);
      showToast({
        title: editor ? 'Edit access requested' : 'Request submitted',
        description: 'The vault owner has been notified.',
        ...anchor,
      });
      refresh();
    } catch (error) {
      logger.error('VaultDetail', editor ? 'Error requesting edit access:' : 'Error requesting access:', error);
      showToast({ title: 'Error', description: (error as Error).message, severity: 'error', ...anchor });
    }
  }, [user, vault, refresh]);

  return { hasPendingRequest, pendingRequestRole, requestAccess };
}
