import { useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { mergeColumns } from '@/lib/inboxDedup';
import { fetchDOIMetadata } from '@/lib/bibtex';
import { inboxItemDoi } from '@/lib/inboxContext';
import { toJson } from '@/lib/json';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import type { InboxItem, InboxSourceType, Publication } from '@/types/database';

function sortInboxItems(a: InboxItem, b: InboxItem): number {
  return a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at);
}

// Sidebar.tsx (always mounted) and the Inbox page (mounted on top of it while
// visiting /inbox) both call useInbox() at once, each for the same user --
// each independently registering postgres_changes callbacks against a
// channel with the SAME topic name ("inbox-items-<userId>") threw
// "cannot add `postgres_changes` callbacks ... after `subscribe()`", since
// the second call raced the first's already-subscribed channel. One shared,
// ref-counted channel per user id, acquired/released by mount/unmount,
// fixes it: exactly one subscribe() per user regardless of how many
// components call the hook at once.
const inboxRealtimeChannels = new Map<string, { channel: ReturnType<typeof supabase.channel>; refCount: number }>();

function acquireInboxRealtimeChannel(userId: string, queryClient: QueryClient): () => void {
  let entry = inboxRealtimeChannels.get(userId);

  if (!entry) {
    const setItems = (updater: (prev: InboxItem[]) => InboxItem[]) => {
      queryClient.setQueryData(inboxItemsQueryKey(userId), (prev: InboxItem[] | undefined) => updater(prev ?? []));
    };

    const channel = supabase
      .channel(`inbox-items-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'inbox_items', filter: `user_id=eq.${userId}` },
        (payload) => {
          const item = payload.new as InboxItem;
          if (item.status !== 'pending') return;
          setItems((prev) => {
            if (prev.some((i) => i.id === item.id)) return prev;
            return [...prev, item].sort(sortInboxItems);
          });
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'inbox_items', filter: `user_id=eq.${userId}` },
        (payload) => {
          const item = payload.new as InboxItem;
          setItems((prev) => {
            if (item.status !== 'pending') return prev.filter((i) => i.id !== item.id);
            const exists = prev.some((i) => i.id === item.id);
            const next = exists ? prev.map((i) => (i.id === item.id ? item : i)) : [...prev, item];
            return next.sort(sortInboxItems);
          });
        },
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'inbox_items', filter: `user_id=eq.${userId}` },
        (payload) => {
          const deletedId = (payload.old as Partial<InboxItem>).id;
          if (!deletedId) return;
          setItems((prev) => prev.filter((i) => i.id !== deletedId));
        },
      )
      .subscribe();

    entry = { channel, refCount: 0 };
    inboxRealtimeChannels.set(userId, entry);
  }

  entry.refCount += 1;

  return () => {
    const current = inboxRealtimeChannels.get(userId);
    if (!current) return;
    current.refCount -= 1;
    if (current.refCount <= 0) {
      supabase.removeChannel(current.channel);
      inboxRealtimeChannels.delete(userId);
    }
  };
}

export interface CreateInboxItemInput {
  sourceType: InboxSourceType;
  sourceRef: string;
  parsedFields: Partial<Publication>;
}

function inboxItemsQueryKey(userId: string | undefined) {
  return ['inbox-items', userId] as const;
}

async function fetchInboxItems(userId: string): Promise<InboxItem[]> {
  const { data, error } = await supabase
    .from('inbox_items')
    .select('*')
    .eq('user_id', userId)
    .eq('status', 'pending')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []) as InboxItem[];
}

// react-query-backed for the same reason useVaults()/useVaultFavorites() are
// (#206): Sidebar.tsx renders a pending-count pill via its own useInbox()
// call, separate from the Inbox page's own call -- a plain useState/useEffect
// hook here meant accepting/rejecting an item on the page never reached the
// Sidebar's independent copy of the list, leaving its pill stale until the
// Sidebar happened to remount. A shared react-query cache means every
// mounted useInbox() call sees the same data, updated in one place.
export function useInbox() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: inboxItemsQueryKey(user?.id),
    queryFn: () => fetchInboxItems(user!.id),
    enabled: !!user,
  });

  // A new [] on every render would change every callback below that depends on items.
  const items = useMemo(() => query.data ?? [], [query.data]);

  const setItems = useCallback((updater: (prev: InboxItem[]) => InboxItem[]) => {
    queryClient.setQueryData(inboxItemsQueryKey(user?.id), (prev: InboxItem[] | undefined) => updater(prev ?? []));
  }, [queryClient, user?.id]);

  // Mirrors useNotifications.ts's postgres_changes pattern: an inbox item
  // captured or filed from outside this browser tab -- the CLI, an agent
  // skill, or the /api/v1/inbox HTTP API -- has no local mutation call to
  // update this cache after, so without a live subscription the queue and
  // the Sidebar's pending-count pill both go stale until a manual refresh.
  // Shared across every mounted useInbox() call for this user (see
  // acquireInboxRealtimeChannel above) -- Sidebar.tsx and the Inbox page
  // are typically both mounted at once.
  // The id, not the user object: useAuth() hands over a new object on token refreshes, and
  // depending on it would tear the channel down and recreate it each time.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    return acquireInboxRealtimeChannel(userId, queryClient);
  }, [userId, queryClient]);

  const createItem = useCallback(async (input: CreateInboxItemInput): Promise<InboxItem | null> => {
    if (!user) return null;
    const { data, error } = await supabase
      .from('inbox_items')
      .insert([{
        user_id: user.id,
        status: 'pending',
        source_type: input.sourceType,
        source_ref: input.sourceRef,
        parsed_fields: input.parsedFields,
      }])
      .select()
      .single();
    if (error || !data) return null;
    const created = data as InboxItem;
    setItems((prev) => [...prev, created]);
    return created;
  }, [user, setItems]);

  // Throws the database's error, so the caller can say the suggestions weren't saved.
  const updateItemHints = useCallback(async (
    id: string,
    hints: Partial<Pick<InboxItem, 'duplicate_of_publication_id' | 'duplicate_of_vault_publication_id' | 'suggested_vault_id' | 'suggested_tag_ids'>>,
  ) => {
    const { error } = await supabase.from('inbox_items').update(hints).eq('id', id);
    if (error) throw error;
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...hints } : item)));
  }, [setItems]);

  // Files the item as a new paper in the vault in one transaction (#225): the paper, its copy in
  // the vault, its tag links and the item's status, all or nothing. On failure it throws the
  // database's error and the item stays in the queue.
  const acceptItem = useCallback(async (id: string, vaultId: string, tagIds: string[]) => {
    const { error } = await supabase.rpc('accept_inbox_item', {
      p_inbox_item_id: id,
      p_target_vault_id: vaultId,
      p_tag_ids: tagIds,
    });
    if (error) throw error;
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, [setItems]);

  const rejectItem = useCallback(async (id: string) => {
    const { error } = await supabase.from('inbox_items').update({ status: 'rejected' }).eq('id', id);
    if (error) return;
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, [setItems]);

  const mergeItem = useCallback(async (id: string) => {
    const item = items.find((i) => i.id === id);
    // Without a known duplicate, "merge" would file the item under a null
    // target and still remove it from the queue -- silently discarding it
    // with no record of what it was supposed to match. The UI only shows
    // the merge action once a duplicate has actually been detected, but
    // guard here too rather than trust that invariant blindly.
    // The duplicate is a library record or a vault copy with none; the item is filed as that one.
    const filed = item ? mergeColumns(item) : null;
    if (!filed) return;
    const { error } = await supabase.from('inbox_items').update({ status: 'merged', ...filed }).eq('id', id);
    if (error) return;
    setItems((prev) => prev.filter((i) => i.id !== id));
  }, [items, setItems]);

  // An item's abstract, looked up by its DOI (the API fills one CrossRef lacks from OpenAlex, then
  // Semantic Scholar) and saved into the item, so it's there next time (#551). Null without a DOI or
  // when no provider has one; a failed lookup throws, so the item can offer to try again.
  const fetchAbstract = useCallback(async (id: string): Promise<string | null> => {
    const item = items.find((i) => i.id === id);
    const doi = item ? inboxItemDoi(item) : null;
    if (!item || !doi) return null;
    let abstract: string | null;
    try {
      abstract = (await fetchDOIMetadata(doi)).abstract?.trim() || null;
    } catch (error) {
      if (/not found/i.test((error as Error).message)) return null;
      throw error;
    }
    if (!abstract) return null;
    const parsed_fields = { ...item.parsed_fields, abstract };
    const { error } = await supabase.from('inbox_items').update({ parsed_fields: toJson(parsed_fields) ?? {} }).eq('id', id);
    if (error) throw error;
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, parsed_fields } : i)));
    return abstract;
  }, [items, setItems]);

  const postponeItem = useCallback(async (id: string) => {
    const maxSortOrder = items.reduce((max, i) => Math.max(max, i.sort_order), 0);
    const nextSortOrder = maxSortOrder + 1;
    const { error } = await supabase.from('inbox_items').update({ sort_order: nextSortOrder }).eq('id', id);
    if (error) return;
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (!target) return prev;
      const rest = prev.filter((i) => i.id !== id);
      return [...rest, { ...target, sort_order: nextSortOrder }];
    });
  }, [items, setItems]);

  return {
    items,
    loading: query.isLoading,
    createItem,
    updateItemHints,
    fetchAbstract,
    acceptItem,
    rejectItem,
    mergeItem,
    postponeItem,
    refresh: query.refetch,
  };
}
