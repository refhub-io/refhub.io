#!/usr/bin/env node
// Measures refhub's pages on the local stack against test/perf/budgets.json (issue #275). Each page
// gets a cold load in headless Chromium, which records:
// - the Supabase requests, leaving out CORS preflights;
// - their size over the wire, each response gzipped, since the local API doesn't compress and
//   production does;
// - the time until the page's first content, and any failed request.
// It exits non-zero when a page goes over budget or a request fails.
//
// usage: npm run perf:check -- [--base http://localhost:8081] [--runs 3] [--page codex] [--json out.json]
// Needs the local stack with test/seed.sh and test/seed-scale.sh loaded, a production build of the
// app running against it (npm run build, then npx vite preview --port 8081), and Chromium: CHROME_PATH, or chromium on the PATH. It signs in as
// test/seed.sh's demo user, or as DEMO_EMAIL / DEMO_PASSWORD. Measure a build, not the dev server:
// pages load on demand, and the dev server compiles each page's code on its first visit.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { setTimeout as sleep } from 'node:timers/promises';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, arg, i, all) => (arg.startsWith('--') ? [...pairs, [arg.slice(2), all[i + 1]]] : pairs), []));
const base = (args.base ?? 'http://localhost:8081').replace(/\/$/, '');
const runs = Number(args.runs ?? 3);
const budgets = JSON.parse(readFileSync(join(repo, 'test/perf/budgets.json'), 'utf8')).pages;

function envFromFile(file) {
  if (!existsSync(file)) return {};
  return Object.fromEntries(readFileSync(file, 'utf8').split('\n')
    .map((line) => /^\s*([A-Z_]+)\s*=\s*"?([^"\n]*)"?\s*$/.exec(line)).filter(Boolean).map((m) => [m[1], m[2]]));
}
const env = { ...envFromFile(join(repo, '.env.local')), ...process.env };
const supabaseUrl = (env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321').replace(/\/$/, '');
const anonKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!anonKey) throw new Error('No VITE_SUPABASE_PUBLISHABLE_KEY: copy test/env.local.example to .env.local, or set it.');
// The demo login test/seed.sh prints, unless DEMO_EMAIL / DEMO_PASSWORD say otherwise.
const seedLogin = /demo login: (\S+) \/ ([^"\n]+)/.exec(readFileSync(join(repo, 'test/seed.sh'), 'utf8')) ?? [];
const email = env.DEMO_EMAIL ?? seedLogin[1];
const password = env.DEMO_PASSWORD ?? seedLogin[2]?.trim();

// The scale data's vaults, looked up as the demo user.
async function lookUpIds() {
  const auth = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  }).then((r) => r.json());
  if (!auth.access_token) throw new Error(`Could not sign in as the demo user: ${auth.error_description ?? auth.msg ?? 'no token'}`);
  const rest = (path) => fetch(`${supabaseUrl}/rest/v1/${path}`, { headers: { apikey: anonKey, Authorization: `Bearer ${auth.access_token}` } }).then((r) => r.json());
  const [own] = await rest('vaults?select=id&name=eq.library%201');
  const [corpus] = await rest('vaults?select=id&public_slug=eq.corpus-priya-raman');
  if (!own || !corpus) throw new Error('The scale data is missing. Run test/seed-scale.sh first.');
  return { own: own.id, corpus: corpus.id };
}

const cards = `!!document.querySelector('[data-onboarding-target="publication-content"] [data-index]')`;
const itemCount = `/\\d[\\d,]*\\s*items/.test(document.body.textContent)`;
function pages(ids) {
  return [
    { name: 'public vault page, signed out', path: '/public/corpus-priya-raman', signedIn: false, ready: `${cards} && ${itemCount}` },
    { name: 'dashboard', path: '/dashboard', ready: `${cards} && /\\d[\\d,]*\\s*distinct papers/.test(document.body.textContent)` },
    { name: 'own vault', path: `/vault/${ids.own}`, ready: `${cards} && ${itemCount}` },
    { name: 'public vault', path: `/vault/${ids.corpus}`, ready: `${cards} && ${itemCount}` },
    { name: 'codex', path: '/codex', ready: `!!document.querySelector('a[href^="/public/"] article')` },
    { name: 'codex topic', path: '/codex/topic/keyword-5', ready: itemCount },
    { name: 'researchers', path: '/users', ready: `!!document.querySelector('main .cursor-pointer h3')` },
    { name: 'profile', path: '/profile/priya_raman', ready: `/\\d+_papers/.test(document.body.textContent)` },
    // These two load your library by design (2.4); they're measured on requests and size only.
    { name: 'collections', path: '/collections', ready: null },
    { name: 'inbox', path: '/inbox', ready: null },
  ].filter((page) => !args.page || page.name.includes(args.page));
}

async function openBrowser() {
  // A throwaway profile, inside the checkout; it's removed afterwards.
  mkdirSync(join(repo, 'node_modules', '.cache'), { recursive: true });
  const profileDir = mkdtempSync(join(repo, 'node_modules', '.cache', 'refhub-perf-'));
  const port = 9300 + Math.floor(Math.random() * 500);
  const chrome = spawn(env.CHROME_PATH ?? 'chromium', ['--headless=new', `--remote-debugging-port=${port}`, '--remote-allow-origins=*', `--user-data-dir=${profileDir}`, '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  // Chromium keeps writing to its profile until it has exited, so wait for that before removing it.
  const close = async () => {
    if (chrome.exitCode === null && chrome.signalCode === null) {
      const exited = new Promise((resolve) => chrome.once('exit', resolve));
      chrome.kill();
      await Promise.race([exited, sleep(5000)]);
      if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill('SIGKILL');
    }
    rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  try {
    let target;
    for (let i = 0; i < 100 && !target; i++) {
      try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch { await sleep(100); }
    }
    if (!target) throw new Error('Chromium did not start. Set CHROME_PATH to a Chromium or Chrome binary.');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
    let id = 0;
    const pending = new Map();
    const listeners = new Set();
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); return; }
      listeners.forEach((listener) => listener(message));
    });
    // Every call times out, so a page that stops answering fails its run instead of hanging the check.
    const send = (method, params = {}, timeoutMs = 30000) => new Promise((resolve, reject) => {
      const callId = ++id;
      const timer = setTimeout(() => { pending.delete(callId); reject(new Error(`${method} got no answer in ${timeoutMs / 1000} s`)); }, timeoutMs);
      pending.set(callId, (message) => { clearTimeout(timer); resolve(message); });
      ws.send(JSON.stringify({ id: callId, method, params }));
    });
    const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
    const waitFor = async (expression, ms = 30000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { if (await evaluate(expression)) return true; await sleep(50); }
      return false;
    };
    await send('Network.enable', { maxTotalBufferSize: 512 * 1024 * 1024, maxResourceBufferSize: 64 * 1024 * 1024 });
    // A JavaScript dialog (alert, confirm, beforeunload) blocks the page and every call into it.
    // Accept it, and say so: a page shouldn't open one on load.
    const dialogs = [];
    await send('Page.enable');
    listeners.add(({ method, params }) => {
      if (method !== 'Page.javascriptDialogOpening') return;
      dialogs.push(`${params.type}: ${params.message}`.slice(0, 120));
      console.error(`  a ${params.type} dialog opened (${params.message.slice(0, 80)}); accepting it`);
      void send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    });
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    return { send, evaluate, waitFor, listeners, dialogs, close: async () => { ws.close(); await close(); } };
  } catch (error) {
    await close();
    throw error;
  }
}

async function signIn(browser) {
  await browser.send('Page.navigate', { url: `${base}/auth` });
  if (!(await browser.waitFor(`!!document.querySelector('#email')`))) throw new Error(`No sign-in form at ${base}/auth. Is the app running?`);
  await browser.evaluate(`document.querySelector('#email').focus()`);
  await browser.send('Input.insertText', { text: email });
  await browser.evaluate(`document.querySelector('#password').focus()`);
  await browser.send('Input.insertText', { text: password });
  await browser.evaluate(`document.querySelector('#password').closest('form').requestSubmit()`);
  if (!(await browser.waitFor(`location.pathname !== '/auth'`))) throw new Error('Signing in through the page failed.');
  await sleep(2000);
}

// One cold load: the app's page cache cleared, then the page, until the network has been quiet for 1.5 s.
async function measure(browser, page) {
  await browser.send('Page.navigate', { url: `${base}/auth` });
  await browser.waitFor(`document.readyState === 'complete'`);
  await browser.evaluate(`new Promise((done) => { const q = indexedDB.deleteDatabase('keyval-store'); q.onsuccess = q.onerror = q.onblocked = () => done(true); })`);
  await browser.send('Page.navigate', { url: 'about:blank' });
  await sleep(300);

  const requests = new Map();
  let open = 0;
  let last = Date.now();
  const recent = [];
  const track = ({ method, params: p }) => {
    if (method === 'Network.requestWillBeSent' && p.request.url.startsWith(supabaseUrl) && p.request.method !== 'OPTIONS') {
      requests.set(p.requestId, { url: p.request.url, status: null, failed: null, done: false });
      open += 1; last = Date.now();
      recent.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${p.request.url.slice(supabaseUrl.length).replace(/\?.*$/, '')}`);
    } else if (!requests.has(p?.requestId)) {
      return;
    } else if (method === 'Network.responseReceived') {
      requests.get(p.requestId).status = p.response.status;
    } else if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') {
      const request = requests.get(p.requestId);
      if (!request.done) { request.done = true; open -= 1; last = Date.now(); }
      request.raw = p.encodedDataLength ?? 0;
      if (method === 'Network.loadingFailed') request.failed = p.errorText;
    }
  };
  const t0 = Date.now();
  browser.listeners.add(track);
  await browser.send('Page.navigate', { url: `${base}${page.path}` });
  let firstContentMs = null;
  if (page.ready) {
    if (await browser.waitFor(page.ready)) firstContentMs = Date.now() - t0;
  }
  let settled = true;
  while (Date.now() - last < 1500 || open > 0) {
    if (Date.now() - t0 > 60000) { settled = false; break; }
    await sleep(100);
  }
  browser.listeners.delete(track);
  if (!settled) console.error(`  ${page.name}: the network never went quiet; the last requests: ${recent.slice(-6).join(', ')}${open > 0 ? ` (${open} still open)` : ''}`);

  let wire = 0;
  let raw = 0;
  const failures = [];
  for (const [requestId, request] of requests) {
    raw += request.raw ?? 0;
    if (request.failed || (request.status ?? 0) >= 400) failures.push(`${request.status ?? request.failed} ${request.url.slice(supabaseUrl.length, supabaseUrl.length + 80)}`);
    const body = await browser.send('Network.getResponseBody', { requestId });
    if (body.result) wire += gzipSync(Buffer.from(body.result.body, body.result.base64Encoded ? 'base64' : 'utf8')).length;
  }
  return { requests: requests.size, wireKB: Math.round(wire / 1024), rawKB: Math.round(raw / 1024), firstContentMs, failures };
}

const median = (values) => {
  const known = values.filter((v) => v !== null).sort((a, b) => a - b);
  return known.length ? known[Math.floor(known.length / 2)] : null;
};

const ids = await lookUpIds();
const results = [];
const browser = await openBrowser();
try {
  const list = pages(ids);
  for (const signedIn of [false, true]) {
    const group = list.filter((page) => (page.signedIn ?? true) === signedIn);
    if (group.length === 0) continue;
    if (signedIn) await signIn(browser);
    for (const page of group) {
      const samples = [];
      for (let i = 0; i < runs; i++) {
        const dialogsBefore = browser.dialogs.length;
        let sample;
        try {
          sample = await Promise.race([
            measure(browser, page),
            sleep(120000).then(() => { throw new Error('the run took over 2 minutes'); }),
          ]);
        } catch (error) {
          sample = { requests: null, wireKB: null, rawKB: null, firstContentMs: null, failures: [String(error.message ?? error)] };
          await browser.send('Page.navigate', { url: 'about:blank' }).catch(() => {});
        }
        sample.failures.push(...browser.dialogs.slice(dialogsBefore).map((d) => `dialog ${d}`));
        samples.push(sample);
        console.error(`${page.name}, run ${i + 1}: ${sample.requests} requests, ${sample.wireKB} KB over the wire, first content ${sample.firstContentMs ?? '-'} ms`);
      }
      results.push({
        page: page.name,
        requests: median(samples.map((s) => s.requests)),
        wireKB: median(samples.map((s) => s.wireKB)),
        rawKB: median(samples.map((s) => s.rawKB)),
        firstContentMs: page.ready ? median(samples.map((s) => s.firstContentMs)) : null,
        failures: [...new Set(samples.flatMap((s) => s.failures))],
      });
    }
  }
} finally {
  await browser.close();
}

let breaches = 0;
// "value / budget", marked OVER when it's above the budget.
const cell = (value, limit, unit, width) => {
  if (value === null) return 'never'.padStart(width);
  const over = limit !== undefined && value > limit;
  if (over) breaches += 1;
  return `${value}${unit}${limit !== undefined ? ` / ${limit}${unit}` : ''}${over ? ' OVER' : ''}`.padStart(width);
};
console.log(`${'page'.padEnd(32)}${'requests'.padStart(14)}${'over the wire'.padStart(24)}${'raw'.padStart(11)}${'first content'.padStart(26)}`);
for (const r of results) {
  const budget = budgets[r.page] ?? {};
  let firstContent = '-'.padStart(26);
  if (r.firstContentMs !== null || budget.firstContentMs) firstContent = cell(r.firstContentMs, budget.firstContentMs, ' ms', 26);
  if (r.firstContentMs === null && budget.firstContentMs) breaches += 1;
  console.log(`${r.page.padEnd(32)}${cell(r.requests, budget.requests, '', 14)}${cell(r.wireKB, budget.wireKB, ' KB', 24)}${`${r.rawKB} KB`.padStart(11)}${firstContent}`);
  if (r.failures.length > 0) { breaches += 1; console.log(`  failed: ${r.failures.join('; ')}`); }
}
if (args.json) writeFileSync(args.json, JSON.stringify(results, null, 2));
console.log(breaches === 0 ? '\nwithin budget' : `\n${breaches} over budget`);
process.exit(breaches === 0 ? 0 : 1);
