import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useVaults } from '@/hooks/useVaults';
import { SidebarDndBoundary } from '@/components/layout/SidebarDndBoundary';
import { PageLoader } from '@/components/ui/loading';

/**
 * A signed-in page while it loads: the sidebar as on every page, and the page loader where the
 * page's content goes. Signed out (or before sign-in is known), the loader fills the screen.
 */
export function PageLoadingShell({ message, selectedVaultId = null }: { message: string; selectedVaultId?: string | null }) {
  const { user } = useAuth();
  const { profile } = useProfile();
  const { ownedVaults, sharedVaults } = useVaults();
  const navigate = useNavigate();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  if (!user) return <PageLoader message={message} fullScreen />;

  return (
    <div className="min-h-screen bg-background flex">
      <SidebarDndBoundary
        vaults={ownedVaults}
        sharedVaults={sharedVaults}
        selectedVaultId={selectedVaultId}
        onSelectVault={(vaultId) => navigate(vaultId ? `/vault/${vaultId}` : '/dashboard')}
        onCreateVault={() => navigate('/dashboard?createVault=1')}
        // Every page gives its sidebar a settings action per vault; the shell does too, or the rows
        // gain their settings button when the page arrives, and names that then wrap move the list.
        onEditVault={(vault) => navigate(`/dashboard?openVault=${vault.id}`)}
        isMobileOpen={isMobileSidebarOpen}
        onMobileClose={() => setIsMobileSidebarOpen(false)}
        profile={profile}
      />
      <main className="flex-1 lg:pl-72 min-w-0 flex flex-col min-h-screen">
        <PageLoader message={message} />
      </main>
    </div>
  );
}
