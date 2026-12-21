import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';

/** /bibbi, the old address of the public intro: the chat when signed in, /meet-bibbi when not. */
export default function BibbiRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={user ? '/bibbi/chat' : '/meet-bibbi'} replace />;
}
