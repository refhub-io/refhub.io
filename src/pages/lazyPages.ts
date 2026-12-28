import { lazy, type ComponentType } from 'react';
import { importWithReload } from '@/lib/chunkReload';

// Every page as its own chunk (#236): the first load used to bring all of them, about 1.9 MB of
// JavaScript before the landing page could paint. Each loads when its route is opened, through
// importWithReload (a chunk gone after a deploy reloads the page), and prefetchPages() fetches the
// rest once the browser is idle, so moving between pages stays instant.
const pageImports = {
  Landing: () => import('./Landing'),
  Bibbi: () => import('./Bibbi'),
  BibbiChat: () => import('./BibbiChat'),
  BibbiRedirect: () => import('./BibbiRedirect'),
  Auth: () => import('./Auth'),
  AuthCallback: () => import('./AuthCallback'),
  OAuthConsent: () => import('./OAuthConsent'),
  Dashboard: () => import('./Dashboard'),
  Activity: () => import('./Activity').then((m) => ({ default: m.Activity })),
  Inbox: () => import('./Inbox').then((m) => ({ default: m.Inbox })),
  NotFound: () => import('./NotFound'),
  PublicVault: () => import('./PublicVaultSimple'),
  VaultDetail: () => import('./VaultDetail'),
  TheCodex: () => import('./TheCodex'),
  CodexTopic: () => import('./CodexTopic'),
  OpenGraphPreview: () => import('./OpenGraphPreview'),
  Users: () => import('./Users'),
  SmartCollections: () => import('./SmartCollections'),
  SmartCollectionDetail: () => import('./SmartCollectionDetail'),
  UserProfile: () => import('./UserProfile'),
  ProfileEdit: () => import('./ProfileEdit'),
  SignupNextSteps: () => import('./SignupNextSteps'),
  ResetPassword: () => import('./ResetPassword'),
  PrivacyPolicy: () => import('./PrivacyPolicy'),
  Support: () => import('./Support'),
  TermsOfService: () => import('./TermsOfService'),
  Walkthrough: () => import('./Walkthrough'),
  Guides: () => import('./Guides'),
  Guide: () => import('./Guide'),
} satisfies Record<string, () => Promise<{ default: ComponentType }>>;

type PageName = keyof typeof pageImports;

export const pages = Object.fromEntries(
  Object.entries(pageImports).map(([name, factory]) => [name, lazy(importWithReload(factory))]),
) as unknown as Record<PageName, ComponentType>;

/** Starts loading one page's code now (the lazy page then finds it loading or loaded). */
export function preloadPage(name: PageName) {
  void pageImports[name]().catch(() => {});
}

const SETTLE_MS = 10_000;
const INTERACTIONS = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;

/**
 * Runs `run` once the page has settled: at the visitor's first interaction, or 10 s after the page
 * has loaded, whichever comes first. Returns a function that cancels it.
 */
export function whenSettled(run: () => void, { delayMs = SETTLE_MS }: { delayMs?: number } = {}): () => void {
  let done = false;
  let timer: number | undefined;
  const fire = () => {
    if (done) return;
    done = true;
    cleanup();
    run();
  };
  const startTimer = () => { timer = window.setTimeout(fire, delayMs); };
  const cleanup = () => {
    if (timer !== undefined) window.clearTimeout(timer);
    window.removeEventListener('load', startTimer);
    for (const type of INTERACTIONS) window.removeEventListener(type, fire);
  };
  for (const type of INTERACTIONS) window.addEventListener(type, fire, { passive: true, once: true });
  if (document.readyState === 'complete') startTimer();
  else window.addEventListener('load', startTimer, { once: true });
  return () => { done = true; cleanup(); };
}

/**
 * Fetches every page's chunk in the background, once the first page has settled (whenSettled) and
 * the browser is idle: started at once, it ran while the first page was still drawing, which phones
 * paid for (#511).
 */
export function prefetchPages(): () => void {
  let cancelled = false;
  let idleHandle: number | undefined;
  const run = () => {
    if (cancelled) return;
    // One at a time: the background fetches shouldn't compete with the page the visitor is on.
    void Object.values(pageImports).reduce(
      (chain, factory) => chain.then(() => (cancelled ? undefined : factory().then(() => undefined, () => undefined))),
      Promise.resolve<void>(undefined),
    );
  };
  const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 2000));
  const cancelSettle = whenSettled(() => { idleHandle = idle(run); });
  return () => {
    cancelled = true;
    cancelSettle();
    if (idleHandle !== undefined) {
      if (window.cancelIdleCallback) window.cancelIdleCallback(idleHandle);
      else window.clearTimeout(idleHandle);
    }
  };
}
