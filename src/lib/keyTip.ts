// The tip to bring your own provider key (OpenAlex in the expand view, Semantic Scholar where it does
// the heavy lifting), shown to everyone without one until they dismiss it: per user and provider, in
// this browser. The OpenAlex dismissal keeps the key it always had.

export type KeyTipProvider = 'openalex' | 'semantic_scholar';

const dismissedKey = (userId: string, provider: KeyTipProvider) =>
  provider === 'openalex' ? `refhub_key_tip_dismissed:${userId}` : `refhub_key_tip_dismissed:${provider}:${userId}`;

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* a convenience only: private browsing may refuse */ }
}

export function keyTipDismissed(userId: string, provider: KeyTipProvider = 'openalex'): boolean {
  return read(dismissedKey(userId, provider)) === '1';
}

export function dismissKeyTip(userId: string, provider: KeyTipProvider = 'openalex') {
  write(dismissedKey(userId, provider), '1');
}
