// Headless Chrome over the built site, for the scripts that need a page rendered: prerender.mjs
// saves pages, prerender-meta.mjs takes the preview cards. Needs Chrome or Chromium: CHROME_PATH,
// or chromium on the PATH.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { failureMatters } from './prerender-html.mjs';

// Page views from the prerender aren't visits.
const BLOCKED = ['*gc.zgo.at*', '*goatcounter.com*'];

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };

// Serves dist/ like the app's dev server: a file if there is one, otherwise the shell, so each
// page starts at its own path.
export function serve(root) {
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://localhost').pathname)).replace(/^(\.\.[/\\])+/, '');
    let file = join(root, path);
    try { if (!(await stat(file)).isFile()) file = join(root, 'index.html'); } catch { file = join(root, 'index.html'); }
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

export async function openBrowser() {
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
export async function render(browser, url) {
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
