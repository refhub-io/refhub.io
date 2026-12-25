import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import changelog from '@/config/changelog';
import { WhatsNewDialog } from '@/components/ui/WhatsNewDialog';
import { ONBOARDING_COMPLETED_EVENT, hasUserDismissedOnboarding } from '@/hooks/useOnboarding';
import { useAuth } from '@/hooks/useAuth';
import { useKeyboardContext } from '@/contexts/KeyboardContext';

const STORAGE_KEY = 'refhub_whats_new_seen';
const latest = changelog[0];
const getSeenId = (): number => parseInt(localStorage.getItem(STORAGE_KEY) ?? '0', 10);

interface WhatsNewValue {
  /** The newest entry hasn't been seen yet (the sidebar's dot). */
  hasUnseen: boolean;
  openDialog: () => void;
}

const WhatsNewContext = createContext<WhatsNewValue>({ hasUnseen: false, openDialog: () => {} });

/**
 * What's New, once for the whole app: it decides when to open the newest entry and renders the one
 * dialog. It used to live in the sidebar, but a page's loading shell draws a sidebar of its own and
 * then the page draws another: each opened the dialog, so it blinked open, shut and open on load.
 */
export function WhatsNewProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const { helpOverlayOpen } = useKeyboardContext();
  const [open, setOpen] = useState(false);
  const [hasUnseen, setHasUnseen] = useState(false);

  const maybeOpenLatest = useCallback(() => {
    if (loading || !user || helpOverlayOpen) return;
    const unseen = latest.id > getSeenId();
    setHasUnseen(unseen);
    if (!unseen) return;
    // New users see onboarding first, then What's New once onboarding is dismissed.
    if (!hasUserDismissedOnboarding(user.id)) return;
    setOpen(true);
  }, [helpOverlayOpen, loading, user]);

  useEffect(() => { maybeOpenLatest(); }, [maybeOpenLatest]);

  useEffect(() => {
    const handleOnboardingCompleted = () => maybeOpenLatest();
    window.addEventListener(ONBOARDING_COMPLETED_EVENT, handleOnboardingCompleted);
    return () => window.removeEventListener(ONBOARDING_COMPLETED_EVENT, handleOnboardingCompleted);
  }, [maybeOpenLatest]);

  const onOpenChange = useCallback((value: boolean) => {
    if (!value) {
      // seen once it's closed
      localStorage.setItem(STORAGE_KEY, String(latest.id));
      setHasUnseen(false);
    }
    setOpen(value);
  }, []);

  const value = useMemo(() => ({ hasUnseen, openDialog: () => setOpen(true) }), [hasUnseen]);

  return (
    <WhatsNewContext.Provider value={value}>
      {children}
      <WhatsNewDialog open={open} onOpenChange={onOpenChange} />
    </WhatsNewContext.Provider>
  );
}

/** The sidebar's view of What's New: the unseen dot, and a way to open it. */
// eslint-disable-next-line react-refresh/only-export-components
export function useWhatsNew(): WhatsNewValue {
  return useContext(WhatsNewContext);
}
