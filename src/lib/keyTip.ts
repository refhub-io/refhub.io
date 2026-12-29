// The tip to bring your own Semantic Scholar or OpenAlex key, for people who expand vaults often:
// before the shared keys run out, not after. Per user, in this browser.

/** Expansions before the tip shows (it shows sooner when the shared limits bite). */
export const KEY_TIP_AFTER_EXPANSIONS = 3;

const countKey = (userId: string) => `refhub_expand_count:${userId}`;
const dismissedKey = (userId: string) => `refhub_key_tip_dismissed:${userId}`;

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* a convenience only: private browsing may refuse */ }
}

/** Counts one expansion (a round 1) and returns the new count. */
export function countExpansion(userId: string): number {
  const next = (Number(read(countKey(userId))) || 0) + 1;
  write(countKey(userId), String(next));
  return next;
}

export function keyTipDismissed(userId: string): boolean {
  return read(dismissedKey(userId)) === '1';
}

export function dismissKeyTip(userId: string) {
  write(dismissedKey(userId), '1');
}
