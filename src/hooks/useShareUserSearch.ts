import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import type { VaultShare } from '@/types/database';
import type { UserSuggestion } from '@/hooks/useVaultShares';

/** The typed search, without what would break the profiles filter (%, _, commas, parentheses). */
export const sanitizeProfileSearch = (value: string) =>
  value
    .trim()
    .replace(/[%_,()]/g, '')
    .replace(/\s+/g, ' ');

/**
 * refhub users matching what the owner types into the share box (name or username by substring,
 * or a whole email address), leaving out the owner and anyone the vault is already shared with.
 * Searches 250 ms after typing stops, from two characters on, while `enabled`.
 */
export function useShareUserSearch({ query, enabled, shares, userId }: {
  query: string;
  enabled: boolean;
  shares: VaultShare[];
  userId: string | undefined;
}) {
  const [suggestions, setSuggestions] = useState<UserSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  // Who the vault is already shared with, as strings: the effect reruns for a new list, not a new array.
  const sharedUserIds = shares.map((share) => share.shared_with_user_id).filter(Boolean).join('\n');
  const sharedEmails = shares.map((share) => share.shared_with_email?.toLowerCase()).filter(Boolean).join('\n');

  useEffect(() => {
    const search = sanitizeProfileSearch(query);
    if (!enabled || query.trim().length < 2 || search.length < 2) {
      setSuggestions([]);
      setLoading(false);
      setOpen(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setOpen(true);
    const timeoutId = window.setTimeout(async () => {
      try {
        const existingUserIds = sharedUserIds.split('\n');
        const existingEmails = sharedEmails.split('\n');

        // Names and usernames match by substring. Profiles don't expose email, so an address
        // only matches whole, on the server, and the result never includes it.
        const searchesEmail = search.includes('@') && !existingEmails.includes(search.toLowerCase());
        const [byName, byEmail] = await Promise.all([
          supabase
            .from('profiles')
            .select('user_id, display_name, username')
            .or(`display_name.ilike.%${search}%,username.ilike.%${search}%`)
            .order('display_name', { ascending: true })
            .order('username', { ascending: true })
            .limit(8),
          searchesEmail
            ? supabase.rpc('find_profile_by_email', { p_email: search })
            : Promise.resolve({ data: [] as UserSuggestion[], error: null }),
        ]);
        if (byName.error) throw byName.error;
        if (byEmail.error) throw byEmail.error;
        if (cancelled) return;

        const seen = new Set<string>();
        setSuggestions([...(byEmail.data || []), ...(byName.data || [])].filter((profile) => {
          if (seen.has(profile.user_id)) return false;
          seen.add(profile.user_id);
          return profile.user_id !== userId && !existingUserIds.includes(profile.user_id);
        }) as UserSuggestion[]);
      } catch (error) {
        logger.error('VaultDialog', 'Error fetching user suggestions:', error);
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [query, enabled, sharedUserIds, sharedEmails, userId]);

  return { suggestions, loading, open, setOpen };
}
