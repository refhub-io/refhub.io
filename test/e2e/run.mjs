#!/usr/bin/env node
// refhub's end-to-end suite: the whole app in a real browser, on the local stack.
//
// Tests are organised view → feature → test: test/e2e/views/<view>/<feature>.mjs, each exporting
//   export default { auth: 'signed-in' | 'signed-out', tests: [{ name, run: async (t) => {...} }] }
// where t is { b (the browser, lib/browser.mjs), env, go(path), see(text), expect(cond, label) }.
// A test passes when run() returns; throw to fail, or call t.skip(reason).
//
// usage: npm run test:e2e -- [--view vault] [--feature export]
// Needs the local stack seeded (test/setup-local-db.sh, test/seed.sh), the app at E2E_APP_URL
// (default http://localhost:8080, `npm run dev`), and Chromium (CHROME_PATH, or chromium on PATH).
// Failure screenshots go to node_modules/.cache/refhub-e2e-shots/.
import { mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openBrowser } from './lib/browser.mjs';
import { loadEnv, signIn } from './lib/session.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, arg, i, all) => (arg.startsWith('--') ? [...pairs, [arg.slice(2), all[i + 1]]] : pairs), []));
const env = loadEnv(repo);
const shots = join(repo, 'node_modules', '.cache', 'refhub-e2e-shots');
mkdirSync(shots, { recursive: true });

class Skip extends Error {}
const viewsDir = join(here, 'views');
const suites = [];
for (const view of readdirSync(viewsDir).sort()) {
  if (args.view && view !== args.view) continue;
  for (const file of readdirSync(join(viewsDir, view)).filter((f) => f.endsWith('.mjs')).sort()) {
    const feature = file.replace(/\.mjs$/, '');
    if (args.feature && feature !== args.feature) continue;
    suites.push({ view, feature, ...(await import(pathToFileURL(join(viewsDir, view, file)).href)).default });
  }
}

const session = await signIn(env);
const storageKey = `sb-${new URL(env.supabaseUrl).hostname.split('.')[0]}-auth-token`;
const b = await openBrowser({ repo });
const counts = { pass: 0, fail: 0, skip: 0 };
let signedIn = null;
const setAuth = async (auth) => {
  if (signedIn === auth) return;
  await b.goto(`${env.app}/about`);
  await b.evaluate(auth === 'signed-in'
    ? `localStorage.clear(); localStorage.setItem(${JSON.stringify(storageKey)}, ${JSON.stringify(JSON.stringify(session))}); localStorage.setItem('theme', 'light'); localStorage.setItem('refhub_whats_new_seen', '9999'); localStorage.setItem('refhub_onboarding_welcome_dismissed_v1:${session.user.id}', 'true'); true`
    : `localStorage.clear(); localStorage.setItem('theme', 'light'); true`);
  signedIn = auth;
};

try {
  let lastView = null;
  for (const suite of suites) {
    if (suite.view !== lastView) { console.log(`\n${suite.view}`); lastView = suite.view; }
    console.log(`  ${suite.feature}`);
    await setAuth(suite.auth ?? 'signed-in');
    for (const test of suite.tests) {
      const errorsBefore = b.consoleErrors.length;
      const t = {
        b, env, session,
        go: (path) => b.goto(env.app + path),
        see: (text, timeout) => b.waitFor(`document.body && document.body.innerText.includes(${JSON.stringify(text)})`, { label: `"${text}" on the page`, timeout }),
        expect: (cond, label) => { if (!cond) throw new Error(`expected ${label}`); },
        skip: (reason) => { throw new Skip(reason); },
      };
      const t0 = Date.now();
      try {
        await test.run(t);
        const errors = b.consoleErrors.slice(errorsBefore).filter((e) => !/Download the React DevTools|favicon/i.test(e));
        if (errors.length) throw new Error(`console errors: ${errors.join(' | ').slice(0, 300)}`);
        counts.pass += 1;
        console.log(`    ✓ ${test.name} (${Date.now() - t0} ms)`);
      } catch (error) {
        if (error instanceof Skip) { counts.skip += 1; console.log(`    - ${test.name} (skipped: ${error.message})`); continue; }
        counts.fail += 1;
        const shot = join(shots, `${suite.view}--${suite.feature}--${test.name.replace(/\W+/g, '-')}.png`);
        await b.screenshot(shot).catch(() => {});
        console.log(`    ✗ ${test.name}\n      ${error.message.split('\n')[0]}\n      screenshot: ${shot}`);
      }
    }
  }
} finally {
  await b.close();
}
console.log(`\n${counts.pass} passed, ${counts.fail} failed, ${counts.skip} skipped`);
process.exitCode = counts.fail ? 1 : 0;
