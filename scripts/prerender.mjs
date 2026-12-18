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
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { failureMatters, pageFile, renderProblem, withPageMeta, withRenderedRoot } from './prerender-html.mjs';

// /tos and /privacy are hand-written pages in public/, served as /tos/ and /privacy/ already.
const PAGES = ['/about', '/bibbi', '/codex'];
// Each prerendered page's own head, in place of the shell's (#319).
const PAGE_META = {
  '/about': {
    title: 'about | refhub.io',
    description: 'refhub is a reference manager for researchers: organize papers into vaults, tag and annotate them, map how they cite each other, and share curated collections.',
    url: 'https://refhub.io/about',
  },
  '/bibbi': {
    title: 'meet bibbi | refhub.io',
    description: 'Meet Bibbi, the little octopus behind refhub’s planned research agent. Preview paper searches, writing help and CLI commands using your own model API key.',
    url: 'https://refhub.io/bibbi',
  },
  '/codex': {
    title: 'the codex | refhub.io',
    description: 'the codex: public vaults of curated research papers on refhub.io, by topic.',
    url: 'https://refhub.io/codex',
  },
};
// Page views from the prerender aren't visits.
const BLOCKED = ['*gc.zgo.at*', '*goatcounter.com*'];
const dist = process.argv[2] ?? 'dist';

const warn = (message) => console.log(process.env.GITHUB_ACTIONS ? `::warning title=prerender::${message}` : `warning: ${message}`);

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };

// Serves dist/ like the app's dev server: a file if there is one, otherwise the shell, so each
// page starts at its own path.
function serve(root) {
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://localhost').pathname)).replace(/^(\.\.[/\\])+/, '');
    let file = join(root, path);
    try { if (!(await stat(file)).isFile()) file = join(root, 'index.html'); } catch { file = join(root, 'index.html'); }
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function openBrowser() {
  const profile = mkdtempSync(join(tmpdir(), 'refhub-prerender-'));
  const port = 9300 + Math.floor(Math.random() * 500);
  const chrome = spawn(process.env.CHROME_PATH ?? 'chromium', ['--headless=new', `--remote-debugging-port=${port}`, '--remote-allow-origins=*', `--user-data-dir=${profile}`, '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
  chrome.on('error', () => {});
  const close = async () => {
    if (chrome.exitCode === null && chrome.signalCode === null) {
      const exited = new Promise((resolve) => chrome.once('exit', resolve));
      chrome.kill();
      await Promise.race([exited, sleep(5000)]);
      if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill('SIGKILL');
    }
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  try {
    let target;
    for (let i = 0; i < 100 && !target; i++) {
      try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch { await sleep(100); }
    }
    if (!target) throw new Error('Chrome did not start. Set CHROME_PATH to a Chrome or Chromium binary.');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
    let id = 0;
    const pending = new Map();
    const listeners = new Set();
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (pending.has(message.id)) { pending.get(message.id)(message.result); pending.delete(message.id); return; }
      listeners.forEach((listener) => listener(message));
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const callId = ++id;
      const timer = setTimeout(() => { pending.delete(callId); reject(new Error(`${method} got no answer in 30 s`)); }, 30000);
      pending.set(callId, (result) => { clearTimeout(timer); resolve(result); });
      ws.send(JSON.stringify({ id: callId, method, params }));
    });
    const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }))?.result?.value;
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: BLOCKED });
    // A dialog would block the page; a public page shouldn't open one, so dismiss it.
    listeners.add(({ method }) => { if (method === 'Page.javascriptDialogOpening') void send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {}); });
    return { send, evaluate, listeners, close: async () => { ws.close(); await close(); } };
  } catch (error) {
    await close();
    throw error;
  }
}

// Loads a page and waits until the network has been quiet for a second, then returns its root.
async function render(browser, url) {
  const inflight = new Set();
  const failed = [];
  let lastActivity = Date.now();
  const onMessage = ({ method, params }) => {
    if (method === 'Network.requestWillBeSent') { inflight.add(params.requestId); lastActivity = Date.now(); }
    if (method === 'Network.loadingFinished') { inflight.delete(params.requestId); lastActivity = Date.now(); }
    if (method === 'Network.loadingFailed') {
      inflight.delete(params.requestId); lastActivity = Date.now();
      if (!params.blockedReason && failureMatters(params.type)) failed.push(`${params.errorText} (${params.type})`);
    }
    if (method === 'Network.responseReceived' && params.response.status >= 400 && failureMatters(params.type)) {
      failed.push(`${params.response.status} ${new URL(params.response.url).pathname}`);
    }
  };
  browser.listeners.add(onMessage);
  try {
    await browser.send('Page.navigate', { url });
    const t0 = Date.now();
    while (Date.now() - t0 < 30000) {
      await sleep(100);
      if (inflight.size === 0 && Date.now() - lastActivity > 1000 && Date.now() - t0 > 1500) break;
    }
    const html = (await browser.evaluate(`document.getElementById('root')?.innerHTML ?? ''`)) ?? '';
    const text = (await browser.evaluate(`document.getElementById('root')?.innerText ?? ''`)) ?? '';
    return { html, text, failed };
  } finally {
    browser.listeners.delete(onMessage);
  }
}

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
    // The existing /bibbi artwork directory can make a static host redirect to /bibbi/.
    if (page === '/bibbi') writeFileSync(join(dist, 'bibbi/index.html'), html);
    console.log(`prerendered ${page} -> ${pageFile(page)} (${Math.round(result.html.length / 1024)} KB)`);
  }
} finally {
  await browser.close();
  server.close();
}
