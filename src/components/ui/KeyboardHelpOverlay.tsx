// The help center's shell, in the startup code: the ? shortcut, ?help= deep links, the help button,
// and the dialog's content (HelpCenter), which loads the first time it opens. Its content (markdown,
// the step-by-step guides for search) stays out of every page's first load; it's fetched in the
// background once the page has settled, so opening it is instant.
import { lazy, Suspense, useEffect, useState } from 'react';
import { Keyboard } from 'lucide-react';
import { useKeyboardContext } from '@/contexts/KeyboardContext';
import { useHotkeys } from '@/hooks/useKeyboardNavigation';
import { useHelpDeepLink } from '@/hooks/useHelpDeepLink';
import { importWithReload } from '@/lib/chunkReload';
import { whenSettled } from '@/pages/lazyPages';
import { KbdHint } from '@/components/ui/KbdHint';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { PageLoader } from '@/components/ui/loading';
import { cn } from '@/lib/utils';

const loadHelpCenter = () => import('@/components/help/HelpCenter');
const HelpCenter = lazy(importWithReload(loadHelpCenter));

export function KeyboardHelpOverlay() {
  const { helpOverlayOpen, setHelpOverlayOpen, toggleHelpOverlay } = useKeyboardContext();
  const [loaded, setLoaded] = useState(false);
  useHelpDeepLink();

  useHotkeys('global', [{
    combo: '?',
    description: 'toggle help center',
    handler: () => { toggleHelpOverlay(); return true; },
  }]);

  useEffect(() => { if (helpOverlayOpen) setLoaded(true); }, [helpOverlayOpen]);
  useEffect(() => whenSettled(() => { void loadHelpCenter(); }), []);

  if (!loaded) return null;
  return (
    <Suspense fallback={(
      <Dialog open={helpOverlayOpen} onOpenChange={setHelpOverlayOpen}>
        <DialogContent className="dialog-mobile flex max-w-[100vw] items-center justify-center sm:h-[88vh] sm:max-w-5xl sm:rounded-2xl">
          <DialogTitle className="sr-only">help center</DialogTitle>
          <PageLoader message="loading_help" />
        </DialogContent>
      </Dialog>
    )}>
      <HelpCenter />
    </Suspense>
  );
}

/** The help button (sidebar, page headers): opens the help center on its home tab. */
export function KeyboardShortcutsButton({ className }: { className?: string }) {
  const { openHelpOverlay } = useKeyboardContext();
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => openHelpOverlay('home')}
      title="help center (?)"
      data-onboarding-target="help-center"
      className={cn('h-9 w-9 text-muted-foreground hover:text-primary relative group', className)}
    >
      <Keyboard className="w-4 h-4" />
      <KbdHint shortcut="?" size="xs" className="absolute -bottom-1 -right-1 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
    </Button>
  );
}
