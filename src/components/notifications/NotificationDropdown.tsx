import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from '@/components/ui/sheet';
import { useNotifications } from '@/hooks/useNotifications';
import { NotificationList } from '@/components/notifications/NotificationList';
import { useAuth } from '@/hooks/useAuth';
import { useIsMobile } from '@/hooks/use-mobile';

export function NotificationDropdown() {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();
  const { user } = useAuth();
  const {
    notifications,
    unreadCount,
    markAllAsRead,
  } = useNotifications();

  // Get the last 5 notifications
  const displayedNotifications = notifications.slice(0, 5);

  const trigger = (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`notifications, ${unreadCount} unread`}
      className="relative size-10 sm:size-9 text-muted-foreground hover:text-foreground hover:bg-secondary"
    >
      <Bell className="w-5 h-5" />
      {unreadCount > 0 && (
        <span className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full bg-primary text-[10px] font-bold flex items-center justify-center text-primary-foreground">
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      )}
    </Button>
  );

  const content = (
    <>
      <div className="flex items-center justify-between p-3 pr-10 border-b border-border">
        <h4 className="font-semibold font-mono">notifications</h4>
        {unreadCount > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs gap-1 font-mono"
            onClick={markAllAsRead}
          >
            <CheckCheck className="w-3.5 h-3.5" />
            mark_all_read
          </Button>
        )}
      </div>

      <div className="max-h-80 overflow-y-auto">
        <NotificationList notifications={displayedNotifications} onNavigate={() => setOpen(false)} />
      </div>

      <div className="p-1 border-t border-border">
        <Button asChild variant="ghost" size="sm" className="w-full text-xs font-mono">
          <Link to="/activity" onClick={() => setOpen(false)}>view_all_activity</Link>
        </Button>
      </div>
    </>
  );

  // Notifications belong to a signed-in user: public pages show no bell to visitors.
  if (!user) return null;

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent
          side="bottom"
          className="p-0 border-t-2 bg-card/95 backdrop-blur-xl rounded-t-xl max-h-[70vh] flex flex-col"
        >
          {content}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        className="w-80 p-0 border-2 bg-card/95 backdrop-blur-xl"
        align="end"
        sideOffset={8}
      >
        {content}
      </PopoverContent>
    </Popover>
  );
}
