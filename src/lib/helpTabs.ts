// The help center's tabs. Types only, so the keyboard context (in the startup code) can name them
// without pulling in the help center's content and search.
export type HelpTab = 'home' | 'keyboard' | 'guide' | 'faq' | 'guides' | 'ai-workflows' | 'resources';

export const HELP_TABS: readonly HelpTab[] = ['home', 'keyboard', 'guide', 'faq', 'guides', 'ai-workflows', 'resources'];

export const isHelpTab = (value: unknown): value is HelpTab => HELP_TABS.includes(value as HelpTab);
