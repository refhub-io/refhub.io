import { useCallback, useEffect, useState, type RefObject } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { showToast } from '@/lib/toast';
import type { Vault, VaultShare } from '@/types/database';

export type ShareRole = 'viewer' | 'editor';

/** A refhub user who can be shared with, as profile search returns them (never their email). */
export interface UserSuggestion {
  user_id: string;
  display_name: string | null;
  username: string | null;
}

/** A share with a name to show: from the share, or from the account behind it. */
async function withDisplayName(share: VaultShare): Promise<VaultShare> {
  if (share.shared_with_name && share.shared_with_email) return share;

  let profile: { display_name: string | null; username: string | null } | null = null;
  if (share.shared_with_user_id) {
    const { data } = await supabase
      .from('profiles')
      .select('display_name, username')
      .eq('user_id', share.shared_with_user_id)
      .single();
    profile = data;
  }
  // No profile by id: find the account behind the address the share was made with. Profiles don't
  // expose email, so the server matches the whole address.
  if (!profile && share.shared_with_email) {
    const { data: matches } = await supabase.rpc('find_profile_by_email', { p_email: share.shared_with_email });
    profile = matches?.[0] ?? null;
  }
  if (!profile) return share;
  return { ...share, shared_with_name: share.shared_with_name || profile.display_name || profile.username || share.shared_with_email };
}

/**
 * The people a vault is shared with, while its settings dialog is open, and the owner's actions on
 * them: share with a refhub user, change someone's role, remove them. Each action reports in a
 * toast at `toastSource`, then reloads the list and calls `onChange`.
 */
export function useVaultShares({ vault, open, userId, userEmail, toastSource, onChange }: {
  vault: Vault | null | undefined;
  open: boolean;
  userId: string | undefined;
  userEmail: string | undefined;
  toastSource: RefObject<Element | null>;
  onChange?: () => void;
}) {
  const [shares, setShares] = useState<VaultShare[]>([]);
  const [adding, setAdding] = useState(false);
  const vaultId = vault?.id ?? null;

  const refresh = useCallback(async () => {
    if (!vaultId) return;
    const { data, error } = await supabase.from('vault_shares').select('*').eq('vault_id', vaultId);
    if (data && !error) setShares(await Promise.all((data as VaultShare[]).map(withDisplayName)));
  }, [vaultId]);

  useEffect(() => {
    if (!vaultId) {
      setShares([]);
      return;
    }
    if (open) void refresh();
  }, [vaultId, open, refresh]);

  const afterChange = useCallback(() => {
    void refresh();
    onChange?.();
  }, [refresh, onChange]);

  /**
   * Shares with the user the owner picked from the suggestions, or else the one whose email or
   * username is exactly `query`. Returns 'no_user' when there's no such user, true once shared.
   */
  const add = useCallback(async (query: string, role: ShareRole, picked: UserSuggestion | null): Promise<true | false | 'no_user'> => {
    if (!vaultId || !userId || !query.trim()) return false;
    const typed = query.trim().toLowerCase();
    if (userEmail?.toLowerCase() === typed) {
      showToast({
        title: 'Cannot share with yourself',
        description: 'You already own this vault. Enter another refhub user email or username to share access.',
        severity: 'error',
        source: toastSource,
      });
      return false;
    }

    setAdding(true);
    try {
      let profile = picked;
      if (!profile) {
        const { data: emailMatches, error: emailLookupError } = typed.includes('@')
          ? await supabase.rpc('find_profile_by_email', { p_email: typed })
          : { data: [] as UserSuggestion[], error: null };
        if (emailLookupError) throw emailLookupError;
        profile = (emailMatches?.[0] as UserSuggestion | undefined) ?? null;
        if (!profile) {
          const { data: usernameMatch, error: usernameLookupError } = await supabase
            .from('profiles')
            .select('user_id, display_name, username')
            .eq('username', typed)
            .maybeSingle();
          if (usernameLookupError) throw usernameLookupError;
          profile = usernameMatch as UserSuggestion | null;
        }
      }
      if (!profile?.user_id) return 'no_user';

      const { error } = await supabase.from('vault_shares').insert({
        vault_id: vaultId,
        // Only an address the owner typed: profiles don't expose other users' email.
        shared_with_email: typed.includes('@') ? typed : null,
        shared_by: userId,
        role,
        shared_with_user_id: profile.user_id,
        shared_with_name: profile.display_name || profile.username || typed,
      });
      if (error) throw error;

      showToast({ title: 'User added ✨', source: toastSource });
      afterChange();
      return true;
    } catch (error) {
      showToast({
        title: 'Could not share vault',
        description: (error as Error).message || 'refhub could not add that user to the vault. Check the user and permission, then try again.',
        severity: 'error',
        source: toastSource,
      });
      return false;
    } finally {
      setAdding(false);
    }
  }, [vaultId, userId, userEmail, toastSource, afterChange]);

  const remove = useCallback(async (shareId: string) => {
    try {
      const { error } = await supabase.from('vault_shares').delete().eq('id', shareId);
      if (error) throw error;
      showToast({ title: 'User removed', source: toastSource });
      afterChange();
    } catch (error) {
      showToast({
        title: 'Could not remove user',
        description: (error as Error).message || 'refhub could not remove this user from the vault. Refresh and try again.',
        severity: 'error',
        source: toastSource,
      });
    }
  }, [toastSource, afterChange]);

  const updateRole = useCallback(async (shareId: string, role: ShareRole) => {
    try {
      const { error } = await supabase.from('vault_shares').update({ role }).eq('id', shareId);
      if (error) throw error;
      showToast({ title: 'Permission updated', source: toastSource });
      afterChange();
    } catch (error) {
      showToast({
        title: 'Could not update permission',
        description: (error as Error).message || 'refhub could not change this vault permission. Refresh and try again.',
        severity: 'error',
        source: toastSource,
      });
    }
  }, [toastSource, afterChange]);

  return { shares, adding, add, remove, updateRole, refresh };
}
