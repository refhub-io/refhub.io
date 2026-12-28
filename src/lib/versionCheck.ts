// Tells an open tab that refhub was deployed again. Each production build writes version.json
// (build/versionFile.ts); the tab asks for it when it comes back into view and every 30 minutes, and
// compares it with its own version. Without this a tab left open keeps running the old code: since
// the background prefetch loads every page's code, it rarely asks for a file that's gone (the only
// other sign of a new build, src/lib/chunkReload.ts). A failed check does nothing.
const INTERVAL_MS = 30 * 60_000;

type FetchLike = (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'json'>>;

/** The deployed version when it differs from `current`; null when it's the same or can't be read. */
export async function deployedVersionIfNewer(current: string, fetchImpl: FetchLike = fetch): Promise<string | null> {
  try {
    const response = await fetchImpl(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    const version = body && typeof body === 'object' && 'version' in body ? (body as { version: unknown }).version : null;
    return typeof version === 'string' && version && version !== current ? version : null;
  } catch {
    return null;
  }
}

/**
 * Checks when the tab comes back into view and every 30 minutes, and calls `onNew` once with the
 * deployed version when it differs; then it stops. Returns a function that stops it.
 */
export function watchForNewVersion(
  current: string,
  onNew: (version: string) => void,
  { fetchImpl = fetch as FetchLike, intervalMs = INTERVAL_MS }: { fetchImpl?: FetchLike; intervalMs?: number } = {},
): () => void {
  let stopped = false;
  const check = async () => {
    if (stopped) return;
    const version = await deployedVersionIfNewer(current, fetchImpl);
    if (version && !stopped) {
      stop();
      onNew(version);
    }
  };
  const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
  const timer = window.setInterval(() => void check(), intervalMs);
  document.addEventListener('visibilitychange', onVisible);
  const stop = () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
  return stop;
}
