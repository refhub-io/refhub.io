import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, FileText, Mail } from 'lucide-react';
import { MobileMenuButton } from '@/components/layout/MobileMenuButton';
import { PageLoadingShell } from '@/components/layout/PageLoadingShell';
import { SidebarDndBoundary } from '@/components/layout/SidebarDndBoundary';
import { NotificationList } from '@/components/notifications/NotificationList';
import { ProfileDialog } from '@/components/profile/ProfileDialog';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/loading';
import { useAuth } from '@/hooks/useAuth';
import { useNotifications } from '@/hooks/useNotifications';
import { useProfile } from '@/hooks/useProfile';
import { useVaults } from '@/hooks/useVaults';

/** Everything that happened around the user's vaults: the bell's notifications, with room to read them. */
export function Activity() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { profile } = useProfile();
  const { ownedVaults, sharedVaults } = useVaults();
  const { notifications, unreadCount, loading, markAllAsRead } = useNotifications();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) navigate('/');
  }, [user, authLoading, navigate]);

  const unread = notifications.filter((n) => !n.read);
  const requestCount = unread.filter((n) => n.type === 'vault_access_requested').length;
  const paperChangeCount = unread.filter((n) => n.type === 'vault_publication_added' || n.type === 'vault_publication_removed').length;

  if (authLoading) return <PageLoadingShell message="loading_activity" />;
  if (!user) return null;

  return (
    <div className="flex min-h-screen bg-background">
      <SidebarDndBoundary
        vaults={ownedVaults}
        sharedVaults={sharedVaults}
        selectedVaultId={null}
        onSelectVault={(vaultId) => navigate(vaultId ? `/vault/${vaultId}` : '/dashboard')}
        onCreateVault={() => navigate('/dashboard?createVault=1')}
        isMobileOpen={isMobileSidebarOpen}
        onMobileClose={() => setIsMobileSidebarOpen(false)}
        profile={profile}
        onEditProfile={() => setIsProfileDialogOpen(true)}
        onEditVault={(vault) => navigate(`/dashboard?openVault=${vault.id}`)}
      />
      <main className="flex-1 lg:pl-72 min-w-0">
        {!isMobileSidebarOpen && (
          <MobileMenuButton onClick={() => setIsMobileSidebarOpen(true)} className="absolute top-2 left-2 z-10 sm:top-4 sm:left-4" />
        )}

        <div className="w-full border-b border-border bg-gradient-to-b from-primary/10 to-background">
          <div className="px-4 lg:px-8 py-4 sm:py-14 text-center">
            <div className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 border border-primary/20 mb-4">
              <Bell className="w-3.5 h-3.5 text-primary" />
              <span className="text-xs font-medium text-primary font-mono">notifications</span>
            </div>
            <h1 className="px-9 sm:px-0 text-xl sm:text-4xl font-bold mb-2 sm:mb-3 font-mono [overflow-wrap:anywhere]">
              <span className="text-gradient">activity</span>
            </h1>
            <p className="text-muted-foreground font-mono text-sm sm:text-base max-w-2xl mx-auto mb-3 sm:mb-6">
              // what happened in the vaults you own and share
            </p>
            <div className="flex flex-wrap justify-center gap-2 sm:gap-4 text-xs sm:text-sm font-mono">
              <span className="inline-flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-primary" />
                <strong>{loading ? '…' : unreadCount}</strong> unread
              </span>
              <span className="inline-flex items-center gap-1.5 text-neon-orange">
                <Mail className="w-3.5 h-3.5" />
                <strong>{loading ? '…' : requestCount}</strong> access request{loading || requestCount !== 1 ? 's' : ''}
              </span>
              <span className="inline-flex items-center gap-1.5 text-neon-green">
                <FileText className="w-3.5 h-3.5" />
                <strong>{loading ? '…' : paperChangeCount}</strong> paper change{loading || paperChangeCount !== 1 ? 's' : ''}
              </span>
            </div>
            {unreadCount > 0 && (
              <Button onClick={() => { void markAllAsRead(); }} variant="glow" className="font-mono mt-6">
                <CheckCheck className="w-4 h-4 mr-2" />
                mark_all_read
              </Button>
            )}
          </div>
        </div>

        <div className="max-w-4xl mx-auto p-4 sm:p-6">
          {loading ? (
            <PageLoader message="loading_activity" />
          ) : (
            <div className="rounded-lg border border-border bg-card overflow-hidden">
              <NotificationList notifications={notifications} />
            </div>
          )}
        </div>
      </main>

      <ProfileDialog open={isProfileDialogOpen} onOpenChange={setIsProfileDialogOpen} />
    </div>
  );
}
