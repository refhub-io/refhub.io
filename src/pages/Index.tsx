
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { pages } from './lazyPages';

const { ProfileEdit } = pages;
import { PageLoader } from '@/components/ui/loading';
import { Navigate } from 'react-router-dom';
import { resolvePostAuthRedirect } from '@/lib/authRedirect';

const Index = () => {
  const { user, loading } = useAuth();
  const { profile, loading: profileLoading } = useProfile();

  if (loading || profileLoading) {
    return <PageLoader message="loading_refhub" fullScreen />;
  }

  if (!user) {
    return <Navigate to="/about" replace />;
  }


  // Show profile setup if user has not completed setup (is_setup === false)
  if (profile && profile.is_setup === false) {
    return <ProfileEdit />;
  }

  // If profile is missing, fallback to loading spinner (should not happen, but safe)
  if (!profile) {
    return <PageLoader message="loading_profile" fullScreen />;
  }

  const redirectAfterLogin = resolvePostAuthRedirect(profile, {
    fallbackPath: '/dashboard',
    consumeStoredRedirect: false,
  });

  // A stored redirect, or the dashboard: always at its own address, inside the app shell. "/" is
  // outside the shell, so it only ever redirects; drawing the Dashboard here crashed the app (3.21.0).
  return <Navigate to={redirectAfterLogin} replace />;
};

export default Index;
