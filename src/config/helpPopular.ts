// The help center's quick links: the home tab's "popular" answers, and the step-by-step guide that
// goes with a guide or ai workflows section (shown under it as "step-by-step guide →").
import type { HelpTab } from '@/lib/helpSearch';

export interface HelpLink {
  label: string;
  tab: HelpTab;
  sectionId?: string;
  /** An address in the app instead (a step-by-step guide); closes the help center. */
  href?: string;
}

export const HELP_POPULAR: HelpLink[] = [
  { label: 'share a vault', tab: 'faq', sectionId: 'how-do-i-share-a-vault' },
  { label: 'connect claude or chatgpt', tab: 'guides', href: '/guides/chat-apps' },
  { label: 'import from zotero', tab: 'guides', href: '/guides/from-zotero' },
  { label: 'set up bibbi', tab: 'guides', href: '/guides/ask-bibbi' },
  { label: 'get an api key', tab: 'faq', sectionId: 'where-do-i-get-an-api-key' },
];

/** Guide / ai workflows section id → the step-by-step guide's slug. */
export const GUIDE_LINKS: Record<string, string> = {
  vaults: 'first-vault',
  'adding-and-importing-papers': 'from-zotero',
  inbox: 'inbox',
  'smart-collections': 'smart-collections',
  'bibbi-the-research-assistant': 'ask-bibbi',
  'discovery-and-enrichment': 'discover-papers',
  'sharing-and-access': 'sharing',
  'favorites-forks-and-sync': 'favorite-fork-sync',
  'the-codex-and-public-vaults': 'curate-the-codex',
  'export-and-citing': 'export-and-cite',
  'chat-apps-and-agents': 'chat-apps',
  'chat-apps-claudeai-and-chatgpt': 'chat-apps',
  setup: 'ai-agents',
};
