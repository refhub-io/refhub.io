// refhub's listings in the chat apps' own directories (refhub-io/.netlify#102). Both were submitted for
// review on 2026-12-27: url stays null until a listing is live, then it becomes a link in connected
// apps (src/components/profile/ConnectedAppsCard.tsx). Until then people add refhub as a custom
// connector with the MCP address.
export interface ChatAppListing {
  app: 'claude' | 'chatgpt';
  url: string | null;
}

export const CHAT_APP_LISTINGS: ChatAppListing[] = [
  { app: 'claude', url: null },
  { app: 'chatgpt', url: null },
];
