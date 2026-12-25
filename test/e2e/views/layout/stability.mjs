// Nothing on a page moves once it has drawn: no layout shift while data, pictures and the
// sidebar load. Each page is loaded fresh; every shift that wasn't caused by input is added up
// (the browser's cumulative layout shift) and must stay under 0.001, i.e. none worth seeing.
const LIMIT = 0.001;
const measure = async (t, path, settleMs = 4000) => {
  const { identifier } = await t.b.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__shifts = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__shifts.push({ v: e.value, src: (e.sources || []).map((s) => { const n = s.node && (s.node.nodeType === 1 ? s.node : s.node.parentElement); return n ? (n.tagName + '.' + String(n.className || '').split(' ').slice(0, 3).join('.')) : '?'; }) }); }).observe({ type: 'layout-shift', buffered: true });` });
  await t.go(path);
  await new Promise((r) => setTimeout(r, settleMs));
  const shifts = await t.b.evaluate('window.__shifts');
  await t.b.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  const total = shifts.reduce((s, x) => s + x.v, 0);
  t.expect(total < LIMIT, `no layout shift on ${path}, got ${total.toFixed(4)} from ${[...new Set(shifts.flatMap((s) => s.src))].slice(0, 4).join(', ')}`);
};
export default {
  tests: [
    { name: 'dashboard', run: (t) => measure(t, '/dashboard') },
    { name: 'a vault', run: (t) => measure(t, '/vault/0b90b774-4aef-423d-ae3c-c592c4b43904') },
    { name: 'researchers', run: (t) => measure(t, '/users') },
    { name: 'codex', run: (t) => measure(t, '/codex') },
    { name: 'inbox', run: (t) => measure(t, '/inbox') },
    { name: 'bibbi chat', run: (t) => measure(t, '/bibbi/chat') },
    { name: 'about', run: (t) => measure(t, '/about') },
    { name: 'meet bibbi', run: (t) => measure(t, '/meet-bibbi') },
    { name: 'walkthrough', run: (t) => measure(t, '/walkthrough') },
  ],
};
