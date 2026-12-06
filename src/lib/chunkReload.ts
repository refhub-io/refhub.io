// After a deploy, a tab opened earlier still asks for the old build's code chunks by name. They're
// gone, and GitHub Pages answers with the 404 page (text/html), so the import fails: "error loading
// dynamically imported module", or a MIME type error in Firefox. Reloading fetches the current
// build. These helpers do that once, and not again within a minute, so a real failure can't loop.
const RELOADED_AT = 'refhub-chunk-reload-at';
const MIN_INTERVAL_MS = 60_000;

/** Whether an error is a code chunk that failed to load (rather than a bug in it). */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
  return /dynamically imported module|Importing a module script failed|Failed to fetch dynamically|error loading dynamically|ChunkLoadError|Loading chunk [\w-]+ failed|disallowed MIME type/i.test(message);
}

/** Reloads the page to pick up the current build, unless that was already tried in the last minute. Returns whether it reloads. */
export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_AT) ?? 0);
    if (Date.now() - last < MIN_INTERVAL_MS) return false;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
  } catch {
    // No sessionStorage (private mode): reload anyway; the browser's own cache makes a loop unlikely.
  }
  window.location.reload();
  return true;
}

/** An import for React.lazy that reloads the page when the chunk is from an older build. */
export function importWithReload<T>(factory: () => Promise<T>): () => Promise<T> {
  return () => factory().catch((error: unknown) => {
    if (isChunkLoadError(error) && reloadForNewVersion()) {
      // The page is reloading: never settle, so nothing renders an error in the meantime.
      return new Promise<T>(() => {});
    }
    throw error;
  });
}
