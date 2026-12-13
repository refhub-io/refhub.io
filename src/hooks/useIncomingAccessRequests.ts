import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import { showToast } from '@/lib/toast';
import type { Vault } from '@/types/database';
import type { Tables } from '@/integrations/supabase/types';
import type { ShareRole } from '@/hooks/useVaultShares';

/** A pending request to join a vault, as its owner sees it. */
export type AccessRequest = Tables<'vault_access_requests'> & {
  /** The requester's name, else their email, else "Someone". */
  display_name: string;
};

/**
 * The pending requests to join a vault, for its owner while the settings dialog is open: loaded on
 * open and live as new ones arrive. Approving shares the vault with the requester in the role the
 * owner picked (the requested one to start with); rejecting closes the request.
 */
export function useIncomingAccessRequests({ vault, open, userId, highlightId, toastSource, onApproved }: {
  vault: Vault | null | undefined;
  open: boolean;
  userId: string | undefined;
  /** A request to highlight and scroll to once loaded (opened from a notification). */
  highlightId?: string;
  toastSource: RefObject<Element | null>;
  /** After an approval added a share. */
  onApproved?: () => void;
}) {
  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [roles, setRoles] = useState<Record<string, ShareRole>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const vaultId = vault?.id ?? null;
  const highlightIdRef = useRef(highlightId);
  highlightIdRef.current = highlightId;

  const refresh = useCallback(async () => {
    if (!vaultId) return;
    const { data, error } = await supabase
      .from('vault_access_requests')
      .select('*')
      .eq('vault_id', vaultId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    if (error) {
      logger.error('VaultDialog', 'Error fetching vault_access_requests:', error);
      return;
    }
    if (!data) return;

    const loaded: AccessRequest[] = data.map((r) => ({
      ...r,
      display_name: r.requester_name || r.requester_email || 'Someone',
    }));
    setRequests(loaded);
    // Each request starts with the role it asked for.
    setRoles(Object.fromEntries(loaded.map((r) => [r.id, r.requested_role === 'editor' ? 'editor' : 'viewer'])));

    const highlight = highlightIdRef.current;
    if (highlight) {
      setSelectedId(highlight);
      setTimeout(() => {
        document.getElementById(`access_req_${highlight}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    }
  }, [vaultId]);

  // Loaded on open, and again whenever a request arrives, so the owner sees it at once.
  useEffect(() => {
    if (!vaultId || !open) return;
    refresh().catch((err) => logger.error('VaultDialog', 'fetchAccessRequests failed:', err));
    const channel = supabase
      .channel(`vault-access-requests-${vaultId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'vault_access_requests', filter: `vault_id=eq.${vaultId}` },
        () => {
          refresh().catch((err) => logger.error('VaultDialog', 'fetchAccessRequests failed after realtime event:', err));
          showToast({ title: 'New access request received' });
        },
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [vaultId, open, highlightId, refresh]);

  const setRole = useCallback((requestId: string, role: ShareRole) => {
    setRoles((prev) => ({ ...prev, [requestId]: role }));
  }, []);

  const failed = useCallback((error: unknown) => showToast({
    title: 'Could not update access request',
    description: (error as Error).message || 'refhub could not update this access request. Refresh and try again.',
    severity: 'error',
    source: toastSource,
  }), [toastSource]);

  const approve = useCallback(async (request: AccessRequest, role: ShareRole = 'viewer') => {
    if (!vaultId || !userId) return;
    try {
      const share: {
        vault_id: string;
        shared_by: string;
        role: ShareRole;
        shared_with_user_id?: string;
        shared_with_name?: string | null;
        shared_with_email?: string;
      } = { vault_id: vaultId, shared_by: userId, role };

      if (request.requester_id) {
        share.shared_with_user_id = request.requester_id;
        const { data: profile } = await supabase
          .from('profiles')
          .select('display_name, username')
          .eq('user_id', request.requester_id)
          .single();
        // The address the requester sent with the request; profiles don't expose email.
        share.shared_with_name = profile?.display_name || profile?.username || request.requester_name || request.requester_email;
        if (request.requester_email) share.shared_with_email = request.requester_email;
      } else if (request.requester_email) {
        share.shared_with_email = request.requester_email;
      }

      const { error: shareError } = await supabase.from('vault_shares').insert(share);
      if (shareError) throw shareError;
      const { error: updateError } = await supabase.from('vault_access_requests').update({ status: 'approved' }).eq('id', request.id);
      if (updateError) throw updateError;

      showToast({ title: 'Request approved', source: toastSource });
      void refresh();
      onApproved?.();
    } catch (error) {
      failed(error);
    }
  }, [vaultId, userId, toastSource, refresh, onApproved, failed]);

  const reject = useCallback(async (request: AccessRequest) => {
    if (!vaultId) return;
    try {
      const { error } = await supabase.from('vault_access_requests').update({ status: 'rejected' }).eq('id', request.id);
      if (error) throw error;
      showToast({ title: 'Request rejected', source: toastSource });
      void refresh();
    } catch (error) {
      failed(error);
    }
  }, [vaultId, toastSource, refresh, failed]);

  return { requests, roles, setRole, selectedId, approve, reject, refresh };
}
