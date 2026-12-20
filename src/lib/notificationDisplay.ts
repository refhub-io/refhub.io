import type { ComponentType } from 'react';
import { Bell, Check, Edit3, FileMinus, FilePlus, GitFork, Heart, Mail, Share2, X } from 'lucide-react';
import type { Notification } from '@/hooks/useNotifications';

interface NotificationStyle {
  icon: ComponentType<{ className?: string }>;
  color: string;
}

const STYLES: Record<Notification['type'], NotificationStyle> = {
  vault_shared: { icon: Share2, color: 'text-blue-400' },
  vault_forked: { icon: GitFork, color: 'text-purple-400' },
  vault_favorited: { icon: Heart, color: 'text-pink-400' },
  vault_access_requested: { icon: Mail, color: 'text-yellow-400' },
  vault_access_approved: { icon: Check, color: 'text-green-400' },
  vault_access_rejected: { icon: X, color: 'text-muted-foreground' },
  publication_updated: { icon: Edit3, color: 'text-green-400' },
  vault_publication_added: { icon: FilePlus, color: 'text-green-400' },
  vault_publication_removed: { icon: FileMinus, color: 'text-orange-400' },
};

/** A notification's icon and color. The database can send a type this build doesn't know yet. */
export function notificationStyle({ type }: Notification): NotificationStyle {
  return STYLES[type] ?? { icon: Bell, color: 'text-muted-foreground' };
}

/** Where clicking a notification goes, or null when it leads nowhere. */
export function notificationPath({ type, data }: Notification): string | null {
  const vaultId = data?.vault_id;
  if (typeof vaultId !== 'string') return null;
  switch (type) {
    case 'vault_shared':
      return '/';
    case 'vault_access_requested':
      // The vault's settings, at the request.
      return `/dashboard?openVault=${vaultId}${data?.request_id ? `&request=${data.request_id}` : ''}`;
    case 'publication_updated':
    case 'vault_access_approved':
    case 'vault_access_rejected':
    case 'vault_publication_added':
    case 'vault_publication_removed':
      return `/vault/${vaultId}`;
    default:
      return null;
  }
}
