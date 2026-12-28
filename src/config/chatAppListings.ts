// refhub's listings in the chat apps' own directories (refhub-io/.netlify#102). A listing's url is null
// while it's under review, then becomes a link in connected apps (src/components/profile/
// ConnectedAppsCard.tsx). Claude's was approved and published on 2026-12-28; ChatGPT's is pending.
// Until a listing is live, people add refhub as a custom connector with the MCP address.
export interface ChatAppListing {
  app: 'claude' | 'chatgpt';
  url: string | null;
}

export const CHAT_APP_LISTINGS: ChatAppListing[] = [
  { app: 'claude', url: 'https://claude.ai/plugins/id/plugin_01Tn6rr8j1Xy2cjEKbMCwgAq' },
  { app: 'chatgpt', url: null },
];
