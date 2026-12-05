#!/usr/bin/env node
// Gives every public vault its own file in the GitHub Pages build (#319), so /public/<slug> is
// served with a 200 and its own title, description and link preview, instead of 404.html's 404.
// Profiles aren't included: /profile/<username> sends signed-out visitors to the landing page, so a
// crawler would get a 200 for a page it can't see. Each file is the built shell with that page's head and an
// empty root: the app renders the page itself, so nothing else from the vault goes into the file.
// The files are as of the last build; the workflow rebuilds weekly, so a vault made private keeps
// only its name and description in a file for up to a week.
//
// It reads with the public key, signed out, so it writes exactly the vaults a signed-out visitor
// (a crawler) can open. If the database can't be reached it warns and leaves the 404 fallback.
//
// Usage: node scripts/prerender-meta.mjs [dist]   (VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { metaDescription, publicVaultFile, withPageMeta } from './prerender-html.mjs';

const dist = process.argv[2] ?? 'dist';
const SITE = 'https://refhub.io';
const MAX_PAGES = Number(process.env.PRERENDER_MAX_PAGES ?? 5000);
const PAGE_SIZE = 1000;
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

try {
  const vaults = await readAll('vaults?select=public_slug,name,description&visibility=eq.public&public_slug=not.is.null&order=public_slug');
  for (const vault of vaults) {
    write(publicVaultFile(vault.public_slug), {
      title: `${vault.name || vault.public_slug} | refhub.io`,
      description: metaDescription(vault.description, 'a curated public vault of papers on refhub.io'),
      url: `${SITE}/public/${vault.public_slug}`,
    });
  }

  console.log(`prerender-meta: ${vaults.length} public vaults read, ${written} pages written${skipped ? `, ${skipped} skipped (a slug the app couldn't have made)` : ''}`);
  if (vaults.length >= MAX_PAGES) warn(`stopped at ${MAX_PAGES} vaults (PRERENDER_MAX_PAGES)`);
} catch (error) {
  warn(`could not read public vaults (${error.message}); their pages keep the 404 fallback`);
}
