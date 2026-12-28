// Startup loading for the app shell (#511). The signed-in shell is a lazy chunk, so signed-out pages
// (the landing page among them) don't carry the sidebar and drag-and-drop. But a lazy shell made a
// signed-in visit load in two steps: the shell's code, then (once it drew) the page's. With a saved
// session, both start at once instead.
import { matchPath } from 'react-router-dom';
import { preloadPage } from '@/pages/lazyPages';

export const loadSignedInShell = () => import('./SignedInShell');

/** The pages inside the shell (App.tsx), by route: a test keeps the two in step. */
export const SHELL_PAGES = [
  ['/dashboard', 'Dashboard'],
  ['/inbox', 'Inbox'],
  ['/activity', 'Activity'],
  ['/users', 'Users'],
  ['/profile/:username', 'UserProfile'],
  ['/collections', 'SmartCollections'],
  ['/collections/:id', 'SmartCollectionDetail'],
  ['/bibbi/chat', 'BibbiChat'],
  ['/bibbi/chat/:conversationId', 'BibbiChat'],
  ['/codex', 'TheCodex'],
  ['/codex/topic/:topicSlug', 'CodexTopic'],
  ['/public/:slug', 'PublicVault'],
  ['/vault/:id', 'VaultDetail'],
] as const;

/** With a saved session on a shell page: the shell's code and the page's code load together. */
export function preloadSignedInStart(pathname: string = window.location.pathname) {
  let signedIn = false;
  for (let i = 0; i < localStorage.length; i += 1) if (/^sb-.*-auth-token$/.test(localStorage.key(i) ?? '')) signedIn = true;
  if (!signedIn) return;
  const page = SHELL_PAGES.find(([path]) => matchPath(path, pathname))?.[1];
  if (!page) return;
  void loadSignedInShell().catch(() => {});
  preloadPage(page);
}
