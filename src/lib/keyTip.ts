// The tip to bring your own OpenAlex key, shown in the expand view to everyone without one until
// they dismiss it (per user, in this browser).

const dismissedKey = (userId: string) => `refhub_key_tip_dismissed:${userId}`;

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* a convenience only: private browsing may refuse */ }
}

export function keyTipDismissed(userId: string): boolean {
  return read(dismissedKey(userId)) === '1';
}

export function dismissKeyTip(userId: string) {
  write(dismissedKey(userId), '1');
}
