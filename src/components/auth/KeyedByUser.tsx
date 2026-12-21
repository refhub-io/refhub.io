import { Fragment, type ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';

/**
 * Remounts its children when the signed-in account changes, so nothing one account loaded (chats,
 * keys, settings) can stay on screen for the next. Session refreshes of the same account change
 * nothing: the children read the latest token themselves.
 */
export function KeyedByUser({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return <Fragment key={user?.id ?? 'signed-out'}>{children}</Fragment>;
}
