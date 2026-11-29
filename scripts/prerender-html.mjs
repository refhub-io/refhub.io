// The parts of scripts/prerender.mjs that don't need a browser: which file a page goes to, how its
// HTML goes into the built shell, and whether a render is good enough to ship.

const EMPTY_ROOT = '<div id="root"></div>';

/** The file GitHub Pages serves for a path: /about is served from about.html, with a 200. */
export function pageFile(route) {
  const path = route.replace(/^\/+|\/+$/g, '');
  // dist/index.html is the shell every other route boots from (the 404 page sends them there), so
  // a signed-out render of / must never replace it.
  if (!path) throw new Error('the root page is not prerendered');
  return `${path}.html`;
}

/** The built shell with the rendered page inside its root element. */
export function withRenderedRoot(template, html) {
  if (template.split(EMPTY_ROOT).length !== 2) {
    throw new Error(`the built index.html must have exactly one ${EMPTY_ROOT}`);
  }
  return template.replace(EMPTY_ROOT, `<div id="root">${html}</div>`);
}

// The requests a page's content comes from. Chrome aborts media requests as it streams them, and a
// missing image or font doesn't change what the page says.
const CONTENT_REQUESTS = new Set(['Document', 'Script', 'Stylesheet', 'Fetch', 'XHR', 'Preflight']);

/** Whether a failed request of this CDP resource type makes the render unfit to ship. */
export function failureMatters(type) {
  return CONTENT_REQUESTS.has(type);
}

/** Why a render shouldn't be shipped, or null when it's fine. */
export function renderProblem({ text, html, failed }) {
  if (!html.trim() || !text.trim()) return 'it rendered empty';
  if (text.includes('page_not_found')) return 'it rendered the not-found page';
  if (failed.length > 0) return `requests failed: ${failed.join(', ')}`;
  return null;
}
