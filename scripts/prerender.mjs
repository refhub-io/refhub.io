// Prerenders the public pages after `vite build`, so GitHub Pages serves them with a 200 and their
// content (#240). GitHub Pages has no routing: any path without a file gets 404.html, with a 404
// status, which sends people on to the app but tells crawlers the page doesn't exist.
//
// Each page is loaded signed out in headless Chrome, from a local server over dist/, and its
// rendered root goes into a copy of the built index.html, saved as dist/<page>.html. GitHub Pages
// serves /about from about.html. The app still starts as usual on top: React replaces the
// prerendered markup when it renders.
//
// A page that doesn't render cleanly is skipped with a warning, and keeps the 404 fallback; the
// deploy goes on. Needs Chrome or Chromium: CHROME_PATH, or chromium on the PATH.
// usage: node scripts/prerender.mjs [dist]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, render, serve } from './prerender-browser.mjs';
import { pageFile, renderProblem, withPageMeta, withRenderedRoot } from './prerender-html.mjs';

// /tos and /privacy are hand-written pages in public/, served as /tos/ and /privacy/ already.
const PAGES = ['/about', '/meet-bibbi', '/walkthrough', '/codex'];
// Each prerendered page's own head, in place of the shell's (#319).
const PAGE_META = {
  '/about': {
    title: 'about | refhub.io',
    description: 'refhub is a reference manager for researchers: organize papers into vaults, tag and annotate them, map how they cite each other, and share curated collections.',
    url: 'https://refhub.io/about',
  },
  '/meet-bibbi': {
    title: 'meet bibbi | refhub.io',
    description: 'Meet Bibbi, refhub’s research octopus: chat with your vaults and papers on your own language model key (OpenAI, Mistral, DeepSeek, Gemini or any OpenAI-compatible endpoint), with answers that cite your library. In preview.',
    url: 'https://refhub.io/meet-bibbi',
  },
  '/walkthrough': {
    title: 'walkthrough | refhub.io',
    description: 'A four-minute tour of refhub: capture papers, organize vaults, read and link them, collaborate, share, ask bibbi, and export.',
    url: 'https://refhub.io/walkthrough',
  },
  '/codex': {
    title: 'the codex | refhub.io',
    description: 'the codex: public vaults of curated research papers on refhub.io, by topic.',
    url: 'https://refhub.io/codex',
  },
};
const dist = process.argv[2] ?? 'dist';

const warn = (message) => console.log(process.env.GITHUB_ACTIONS ? `::warning title=prerender::${message}` : `warning: ${message}`);

const template = readFileSync(join(dist, 'index.html'), 'utf8');
withRenderedRoot(template, '');

const server = await serve(dist);
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await openBrowser();
} catch (error) {
  warn(`no page was prerendered: ${error.message}`);
  server.close();
  process.exit(0);
}
try {
  for (const page of PAGES) {
    // Never shadow a page that's already a file in the build.
    const own = [pageFile(page), join(page, 'index.html')].find((f) => existsSync(join(dist, f)));
    if (own) {
      warn(`${page} was not prerendered: dist/${own} already exists`);
      continue;
    }
    const result = await render(browser, `${base}${page}`);
    const problem = renderProblem(result);
    if (problem) {
      warn(`${page} was not prerendered, so it keeps the 404 fallback: ${problem}`);
      continue;
    }
    const html = withRenderedRoot(withPageMeta(template, PAGE_META[page]), result.html);
    writeFileSync(join(dist, pageFile(page)), html);
    console.log(`prerendered ${page} -> ${pageFile(page)} (${Math.round(result.html.length / 1024)} KB)`);
  }
} finally {
  await browser.close();
  server.close();
}
