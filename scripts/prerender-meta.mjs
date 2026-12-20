#!/usr/bin/env node
// Gives every public vault its own file in the GitHub Pages build (#319), so /public/<slug> is
// served with a 200 and its own title, description and link preview, instead of 404.html's 404.
// Profiles aren't included: /profile/<username> sends signed-out visitors to the landing page, so a
// crawler would get a 200 for a page it can't see. Each file is the built shell with that page's head and an
// empty root: the app renders the page itself, so nothing else from the vault goes into the file.
// Each vault also gets its own preview image: headless Chrome takes a picture of its card
// (/opengraphpreview/<id>, src/pages/OpenGraphPreview.tsx) as dist/og/<slug>.jpg. A vault whose card
// fails, or any vault when there's no Chrome, keeps the site's image.
// The files are as of the last build; the workflow rebuilds daily, so a vault made private keeps
// its preview (name, description, author, paper count and top tags) for up to a day.
//
// It reads with the public key, signed out, so it writes exactly the vaults a signed-out visitor
// (a crawler) can open. If the database can't be reached it warns and leaves the 404 fallback.
//
// Usage: node scripts/prerender-meta.mjs [dist]   (VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, CHROME_PATH)
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { openBrowser, render, serve } from './prerender-browser.mjs';
import { metaDescription, publicVaultFile, withPageMeta } from './prerender-html.mjs';

const dist = process.argv[2] ?? 'dist';
const SITE = 'https://refhub.io';
const MAX_PAGES = Number(process.env.PRERENDER_MAX_PAGES ?? 5000);
const PAGE_SIZE = 1000;
// A card takes about two seconds, so only the latest vaults get one.
const MAX_CARDS = Number(process.env.PRERENDER_MAX_CARDS ?? 200);
const warn = (message) => console.log(process.env.GITHUB_ACTIONS ? `::warning title=prerender-meta::${message}` : `warning: ${message}`);

const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  warn('VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY is not set; public vault pages keep the 404 fallback');
  process.exit(0);
}

async function readAll(path) {
  const rows = [];
  for (let from = 0; rows.length < MAX_PAGES; from += PAGE_SIZE) {
    const res = await fetch(`${url}/rest/v1/${path}`, {
      headers: { apikey: key, authorization: `Bearer ${key}`, range: `${from}-${from + PAGE_SIZE - 1}`, 'range-unit': 'items' },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`${path.split('?')[0]}: HTTP ${res.status}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows.slice(0, MAX_PAGES);
}

const template = readFileSync(join(dist, 'index.html'), 'utf8');
let written = 0;
let skipped = 0;

function write(file, meta) {
  if (!file) {
    skipped += 1;
    return;
  }
  const path = join(dist, file);
  // Never replace a file the build already has.
  if (existsSync(path)) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, withPageMeta(template, meta));
  written += 1;
}

/** Takes each vault's card; returns the image URL by slug, for those that worked. */
async function takeCards(vaults) {
  const images = new Map();
  if (vaults.length === 0) return images;
  const server = await serve(dist);
  let browser;
  try {
    browser = await openBrowser();
    mkdirSync(join(dist, 'og'), { recursive: true });
    for (const vault of vaults) {
      try {
        const { failed } = await render(browser, `http://127.0.0.1:${server.address().port}/opengraphpreview/${vault.id}`);
        const clip = await browser.evaluate(`(async () => {
          const card = document.querySelector('[data-preview="${vault.id}"]');
          if (!card) return null;
          await document.fonts.ready;
          const { x, y, width, height } = card.getBoundingClientRect();
          return { x, y, width, height, scale: 1 };
        })()`);
        if (!clip) throw new Error(failed.join(', ') || 'the card did not render');
        const shot = await browser.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip });
        const image = Buffer.from(shot.data, 'base64');
        writeFileSync(join(dist, 'og', `${vault.public_slug}.jpg`), image);
        // Apps keep the image by its URL, so a changed card needs a new one.
        const version = createHash('sha256').update(image).digest('hex').slice(0, 8);
        images.set(vault.public_slug, `${SITE}/og/${vault.public_slug}.jpg?v=${version}`);
      } catch (error) {
        warn(`no preview card for ${vault.public_slug}, so it keeps the site's image: ${error.message}`);
      }
    }
  } catch (error) {
    warn(`no preview cards, so vaults keep the site's image: ${error.message}`);
  } finally {
    await browser?.close();
    server.close();
  }
  return images;
}

try {
  const vaults = await readAll('vaults?select=id,public_slug,name,description&visibility=eq.public&public_slug=not.is.null&order=updated_at.desc,id');
  const images = await takeCards(vaults.filter((vault) => publicVaultFile(vault.public_slug)).slice(0, MAX_CARDS));
  for (const vault of vaults) {
    write(publicVaultFile(vault.public_slug), {
      title: `${vault.name || vault.public_slug} | refhub.io`,
      description: metaDescription(vault.description, 'a curated public vault of papers on refhub.io'),
      url: `${SITE}/public/${vault.public_slug}`,
      image: images.get(vault.public_slug),
    });
  }

  console.log(`prerender-meta: ${vaults.length} public vaults read, ${written} pages written, ${images.size} preview cards${skipped ? `, ${skipped} skipped (a slug the app couldn't have made)` : ''}`);
  if (vaults.length >= MAX_PAGES) warn(`stopped at ${MAX_PAGES} vaults (PRERENDER_MAX_PAGES)`);
} catch (error) {
  warn(`could not read public vaults (${error.message}); their pages keep the 404 fallback`);
}
