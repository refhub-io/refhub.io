// Headless Chromium over CDP for the end-to-end suite. A throwaway profile under node_modules/.cache
// (a long path breaks Chromium's socket), every call timed out so a stuck page fails its test
// instead of hanging the run, and the browser's whole process group killed when done.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function openBrowser({ repo, chrome = process.env.CHROME_PATH ?? 'chromium', width = 1400, height = 1000 }) {
  const cache = join(repo, 'node_modules', '.cache');
  mkdirSync(cache, { recursive: true });
  const profile = mkdtempSync(join(cache, 'refhub-e2e-'));
  const port = 9300 + Math.floor(Math.random() * 500);
  const proc = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, '--remote-allow-origins=*', `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', 'about:blank'], { detached: true, stdio: 'ignore' });
  const close = () => {
    try { process.kill(-proc.pid, 'SIGKILL'); } catch { /* already gone */ }
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  process.on('exit', close);
  let target;
  for (let i = 0; i < 100 && !target; i += 1) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch { await sleep(100); }
  }
  if (!target) { close(); throw new Error('Chromium did not start: set CHROME_PATH to a Chromium or Chrome binary.'); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
  let id = 0;
  const pending = new Map();
  const consoleErrors = [];
  /** @type {Set<(msg: any) => void>} */
  const listeners = new Set();
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    for (const listener of listeners) listener(msg);
    if (msg.method === 'Runtime.exceptionThrown') consoleErrors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    // A JavaScript dialog blocks the page and every call into it: accept it, and count it as an error.
    if (msg.method === 'Page.javascriptDialogOpening') {
      consoleErrors.push(`a ${msg.params.type} dialog opened: ${msg.params.message}`);
      void send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    }
  });
  const send = (method, params = {}, timeoutMs = 30000) => new Promise((resolve, reject) => {
    const callId = ++id;
    const timer = setTimeout(() => { pending.delete(callId); reject(new Error(`${method} got no answer in ${timeoutMs / 1000} s`)); }, timeoutMs);
    pending.set(callId, (msg) => { clearTimeout(timer); if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result); });
    ws.send(JSON.stringify({ id: callId, method, params }));
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] }).catch(() => {});
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return {
    send, evaluate, consoleErrors,
    /** Listens to browser events (e.g. Fetch.requestPaused); returns a function that stops listening. */
    on(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    async goto(url) { await send('Page.navigate', { url }); await sleep(400); },
    /** Waits until a page expression is truthy; throws with `label` after `timeout`. */
    async waitFor(expression, { timeout = 20000, label = expression } = {}) {
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        try { if (await evaluate(`Boolean(${expression})`)) return; } catch { /* page navigating */ }
        await sleep(100);
      }
      throw new Error(`timed out waiting for: ${label}`);
    },
    /** A real mouse click in the middle of the element an expression finds. */
    async click(expression) {
      const box = await evaluate(`(() => { const e = ${expression}; if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
      if (!box) throw new Error(`nothing to click: ${expression}`);
      const [x, y] = box;
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      await sleep(150);
    },
    async type(text) { await send('Input.insertText', { text }); },
    /** A key press; `ctrl` holds Control (Meta on a Mac is the app's equivalent). */
    async key(key, { ctrl = false } = {}) {
      const codes = { Enter: 13, Escape: 27 };
      const code = key.length === 1 ? `Key${key.toUpperCase()}` : key;
      const keyCode = codes[key] ?? (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
      for (const type of ['keyDown', 'keyUp']) {
        await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: keyCode, modifiers: ctrl ? 2 : 0, ...(type === 'keyDown' && key === 'Enter' ? { text: '\r' } : {}) });
      }
      await sleep(100);
    },
    async screenshot(file) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(file, Buffer.from(data, 'base64'));
    },
    close: async () => { ws.close(); close(); },
  };
}
