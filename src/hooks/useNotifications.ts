import { useCallback, useEffect } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { logger } from '@/lib/logger';

export interface Notification {
  id: string;
  user_id: string;
  type:
    | 'vault_shared'
    | 'vault_forked'
    | 'vault_favorited'
    | 'publication_updated'
    | 'vault_access_requested'
    | 'vault_access_approved'
    | 'vault_access_rejected'
    | 'vault_publication_added'
    | 'vault_publication_removed';
  title: string;
  message: string | null;
  data: Record<string, unknown> | null;
  read: boolean;
  created_at: string;
}

const notificationsKey = (userId: string | null) => ['notifications', userId] as const;

async function fetchNotifications(userId: string): Promise<Notification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as Notification[];
}

// One realtime subscription per tab and user, however many components show notifications (a page
// can have several bells: one per paper list). Each used to open its own channel, under the same
// name, and fetch its own copy (#236).
const channels = new Map<string, { channel: RealtimeChannel; users: number }>();

function retainChannel(userId: string, queryClient: QueryClient): () => void {
  let entry = channels.get(userId);
  if (!entry) {
    const update = (change: (prev: Notification[]) => Notification[]) =>
      queryClient.setQueryData<Notification[]>(notificationsKey(userId), (prev) => change(prev ?? []));
    const filter = `user_id=eq.${userId}`;
    const channel = supabase
      .channel(`notifications-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter }, (payload) => {
        const added = payload.new as Notification;
        update((prev) => (prev.some((n) => n.id === added.id) ? prev : [added, ...prev]));
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'notifications', filter }, (payload) => {
        const changed = payload.new as Notification;
        update((prev) => prev.map((n) => (n.id === changed.id ? changed : n)));
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'notifications', filter }, (payload) => {
        const gone = payload.old as Notification;
        update((prev) => prev.filter((n) => n.id !== gone.id));
      })
      .subscribe();
    entry = { channel, users: 0 };
    channels.set(userId, entry);
  }
  entry.users += 1;
  return () => {
    const current = channels.get(userId);
    if (!current) return;
    current.users -= 1;
    if (current.users <= 0) {
      channels.delete(userId);
      void supabase.removeChannel(current.channel);
    }
  };
}

/**
 * The signed-in user's latest 50 notifications, shared by every component that shows them: one
 * fetch per page (a shared React Query cache, keyed on the user's id), kept current by one realtime
 * channel. The unread count is worked out from the list.
 */
export function useNotifications() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();
  const key = notificationsKey(userId);

  const query = useQuery({
    queryKey: key,
    queryFn: () => fetchNotifications(userId!),
    enabled: !!userId,
    // Realtime keeps it current while the page is open; a reload refetches after half a minute.
    staleTime: 30 * 1000,
  });

  useEffect(() => {
    if (!userId) return;
    return retainChannel(userId, queryClient);
  }, [userId, queryClient]);

  const update = useCallback((change: (prev: Notification[]) => Notification[]) => {
    queryClient.setQueryData<Notification[]>(notificationsKey(userId), (prev) => change(prev ?? []));
  }, [queryClient, userId]);

  const notifications = query.data ?? [];
  const unreadCount = notifications.filter((n) => !n.read).length;

  const markAsRead = async (notificationId: string) => {
    try {
      const { error } = await supabase.from('notifications').update({ read: true }).eq('id', notificationId);
      if (error) throw error;
      update((prev) => prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n)));
    } catch (error) {
      logger.error('useNotifications', 'Error marking notification as read:', error);
    }
  };

  const markAllAsRead = async () => {
    if (!userId) return;
    try {
      const { error } = await supabase.from('notifications').update({ read: true }).eq('user_id', userId).eq('read', false);
      if (error) throw error;
      update((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (error) {
      logger.error('useNotifications', 'Error marking all notifications as read:', error);
    }
  };

  const deleteNotification = async (notificationId: string) => {
    try {
      const { error } = await supabase.from('notifications').delete().eq('id', notificationId);
      if (error) throw error;
      update((prev) => prev.filter((n) => n.id !== notificationId));
    } catch (error) {
      logger.error('useNotifications', 'Error deleting notification:', error);
    }
  };

  return {
    notifications,
    unreadCount,
    loading: !!userId && query.isLoading,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    refetch: () => queryClient.invalidateQueries({ queryKey: key }),
  };
}
