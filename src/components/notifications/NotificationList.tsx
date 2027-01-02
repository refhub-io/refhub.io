import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { Check, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useNotifications, type Notification } from '@/hooks/useNotifications';
import { notificationPath, notificationStyle } from '@/lib/notificationDisplay';
import { cn } from '@/lib/utils';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';

interface NotificationListProps {
  notifications: Notification[];
  /** Called when opening a notification leaves for another page. */
  onNavigate?: () => void;
  /** The activity page: bibbi, asleep, when there's nothing yet. The dropdown stays plain. */
  art?: boolean;
}

/** Notifications as rows, for the bell and the activity page: open one, mark it read or delete it. */
export function NotificationList({ notifications, onNavigate, art = false }: NotificationListProps) {
  const navigate = useNavigate();
  const { markAsRead, deleteNotification } = useNotifications();

  const open = (notification: Notification) => {
    if (!notification.read) void markAsRead(notification.id);
    const path = notificationPath(notification);
    if (!path) return;
    onNavigate?.();
    navigate(path);
  };

  if (notifications.length === 0) {
    return (
      <div className="p-6 text-center text-sm text-muted-foreground font-mono">
        {art && <BibbiReaction mood="sleepy" size="lg" className="mb-4" />}
        <p>// no notifications yet</p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-border">
      {notifications.map((notification) => {
        const { icon: Icon, color } = notificationStyle(notification);
        return (
          <li
            key={notification.id}
            className={cn('flex items-center gap-1 pr-2 hover:bg-muted/50 transition-colors relative', !notification.read && 'bg-primary/5')}
          >
            {!notification.read && (
              <span className="absolute left-1.5 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-primary" aria-label="unread" role="img" />
            )}
            <button type="button" onClick={() => open(notification)} className="flex flex-1 min-w-0 gap-3 py-3 pl-5 text-left">
              <span className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0', notification.read ? 'bg-muted' : 'bg-primary/10')}>
                <Icon className={cn('w-4 h-4', color)} />
              </span>
              <span className="flex-1 min-w-0">
                <span className={cn('block text-sm truncate', !notification.read && 'font-medium')}>{notification.title}</span>
                <span className="block text-xs text-muted-foreground break-words line-clamp-2">{notification.message}</span>
                <span className="block text-xs text-muted-foreground mt-0.5 font-mono">
                  {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true })}
                </span>
              </span>
            </button>
            {!notification.read && (
              <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label="mark read" onClick={() => { void markAsRead(notification.id); }}>
                <Check className="w-3.5 h-3.5" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
              aria-label="delete notification"
              onClick={() => { void deleteNotification(notification.id); }}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
