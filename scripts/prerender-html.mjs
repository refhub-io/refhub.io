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

const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

/** A description fit for a meta tag: one line, at most 160 characters. */
export function metaDescription(text, fallback) {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!line) return fallback;
  return line.length <= 160 ? line : `${line.slice(0, 157).trimEnd()}…`;
}

// The tags index.html carries for every page, by how each is written in it.
const DEFAULT_IMAGE = 'https://refhub.io/og-image.png';
const META_TAGS = [
  [/<title>[^<]*<\/title>/, (m) => `<title>${escapeHtml(m.title)}</title>`],
  [/<meta name="title" content="[^"]*" \/>/, (m) => `<meta name="title" content="${escapeHtml(m.title)}" />`],
  [/<meta name="description" content="[^"]*" \/>/, (m) => `<meta name="description" content="${escapeHtml(m.description)}" />`],
  [/<meta property="og:url" content="[^"]*" \/>/, (m) => `<meta property="og:url" content="${escapeHtml(m.url)}" />`],
  [/<meta property="og:title" content="[^"]*" \/>/, (m) => `<meta property="og:title" content="${escapeHtml(m.title)}" />`],
  [/<meta property="og:description" content="[^"]*" \/>/, (m) => `<meta property="og:description" content="${escapeHtml(m.description)}" />`],
  [/<meta name="twitter:url" content="[^"]*" \/>/, (m) => `<meta name="twitter:url" content="${escapeHtml(m.url)}" />`],
  [/<meta name="twitter:title" content="[^"]*" \/>/, (m) => `<meta name="twitter:title" content="${escapeHtml(m.title)}" />`],
  [/<meta name="twitter:description" content="[^"]*" \/>/, (m) => `<meta name="twitter:description" content="${escapeHtml(m.description)}" />`],
  [/<meta property="og:image" content="[^"]*" \/>/, (m) => `<meta property="og:image" content="${escapeHtml(m.image ?? DEFAULT_IMAGE)}" />`],
  [/<meta name="twitter:image" content="[^"]*" \/>/, (m) => `<meta name="twitter:image" content="${escapeHtml(m.image ?? DEFAULT_IMAGE)}" />`],
];

/** The built shell with a page's own title, description and link preview in its head. Without an image, the site's. */
export function withPageMeta(template, meta) {
  let html = template;
  for (const [pattern, tag] of META_TAGS) {
    if (!pattern.test(html)) throw new Error(`the built index.html has no tag matching ${pattern}`);
    html = html.replace(pattern, () => tag(meta));
  }
  return html;
}

// normalizeVaultPublicSlug (src/lib/vaultSlug.ts) makes only these.
const PUBLIC_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The file for a public vault, or null when the slug isn't one the app could have made. It comes
 * from the database, so it's checked before it becomes part of a file path.
 */
export function publicVaultFile(slug) {
  if (typeof slug !== 'string' || !PUBLIC_SLUG.test(slug)) return null;
  return `public/${slug}.html`;
}
