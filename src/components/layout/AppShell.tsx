// One app shell (#511): the layout route around the app's pages. It owns the frame every page used to
// draw for itself, so navigating keeps it instead of rebuilding it:
// - waiting for sign-in (no layout that depends on it before it's known);
// - the sidebar (signed in only), its room (lg:pl-72, or lg:pl-20 folded to icons) and the mobile menu's state;
// - the vault dialog (create, edit) with its delete / archive confirmations, and the profile modal,
//   including ?createVault=1 and ?openVault=<id>[&request=<id>] on any page;
// - one drag-and-drop context, so a paper card dragged onto a sidebar vault works on every page that
//   registers what a drop does (useShellDropHandler);
// - a loader in the content area while a page's code loads, the sidebar staying put.
// Pages render only their content, and reach the shell through useAppShell().
import { lazy, Suspense, useMemo, type ReactNode } from 'react';
import { Navigate, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { PageLoader } from '@/components/ui/loading';
import { AppShellContext, type AppShellApi } from './appShellContext';

import { loadSignedInShell } from './shellPreload';

// The signed-in shell (sidebar, drag-and-drop) is its own chunk, so signed-out pages don't carry it.
// With a saved session it starts loading at startup, alongside the page's code (shellPreload.ts).
const SignedInShell = lazy(loadSignedInShell);

/** A page for signed-in people only: signed out, it sends the visitor to `to`. */
export function RequireAuth({ to = '/', children }: { to?: string; children: ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to={to} replace />;
  return <>{children}</>;
}

export function AppShell() {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader message="loading_refhub" fullScreen />;
  if (!user) {
    // Signed out: public pages draw full width with their own top bar.
    // The one main landmark is the shell's, signed in or out: pages never draw their own.
    return (
      <SignedOutShell>
        <main className="min-h-screen bg-background flex flex-col">
          <Suspense fallback={<PageLoader message="loading_refhub" />}><Outlet /></Suspense>
        </main>
      </SignedOutShell>
    );
  }
  return (
    <Suspense fallback={<PageLoader message="loading_refhub" fullScreen />}>
      <SignedInShell />
    </Suspense>
  );
}

/** Signed out there's no sidebar, but pages still ask the shell (a no-op menu, the sign-in page for vault actions). */
function SignedOutShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const api = useMemo<AppShellApi>(() => ({
    isMobileMenuOpen: false,
    openMobileMenu: () => {},
    openCreateVault: () => navigate('/auth'),
    openEditVault: () => navigate('/auth'),
    onVaultsChanged: () => () => {},
    setDropHandler: () => {},
  }), [navigate]);
  return <AppShellContext.Provider value={api}>{children}</AppShellContext.Provider>;
}

