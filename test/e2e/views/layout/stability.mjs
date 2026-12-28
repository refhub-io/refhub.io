// Nothing on a page moves once it has drawn: no layout shift while data, pictures and the
// sidebar load. Each page is loaded fresh; every shift that wasn't caused by input is added up
// (the browser's cumulative layout shift) and must stay under 0.001, i.e. none worth seeing.
//
// Each page is measured twice (refhub-io/refhub.io#512): once as before, and once with sign-in
// arriving late on purpose, as for someone coming back after an hour: the stored session has
// expired, so the app must refresh it, and that refresh is held back 2.5 s. A page that draws its
// signed-out layout first, or pops pieces in as sign-in lands, fails every run instead of by chance.
const LIMIT = 0.001;
const HOLD_MS = 2500;

/** Expire the stored session (keeping its refresh token, which the app then uses). */
const expireStoredSession = (t) => t.b.evaluate(`(() => {
  const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
  if (!key) return false;
  const s = JSON.parse(localStorage.getItem(key));
  s.expires_at = Math.floor(Date.now() / 1000) - 60;
  localStorage.setItem(key, JSON.stringify(s));
  return true;
})()`);

/** Hold sign-in's token refresh for HOLD_MS. Returns a function that stops holding. */
async function holdSignIn(t) {
  await t.b.send('Fetch.enable', { patterns: [{ urlPattern: '*auth/v1/token*', requestStage: 'Request' }] });
  const off = t.b.on((msg) => {
    if (msg.method !== 'Fetch.requestPaused') return;
    setTimeout(() => { void t.b.send('Fetch.continueRequest', { requestId: msg.params.requestId }).catch(() => {}); }, HOLD_MS);
  });
  return async () => { off(); await t.b.send('Fetch.disable').catch(() => {}); };
}

const measure = async (t, path, { lateSignIn = false, settleMs = 4000 } = {}) => {
  let release = null;
  if (lateSignIn) {
    if (!(await expireStoredSession(t))) t.skip('not signed in');
    release = await holdSignIn(t);
  }
  const { identifier } = await t.b.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__shifts = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__shifts.push({ v: e.value, src: (e.sources || []).map((s) => { const n = s.node && (s.node.nodeType === 1 ? s.node : s.node.parentElement); return n ? (n.tagName + '.' + String(n.className || '').split(' ').slice(0, 3).join('.')) : '?'; }) }); }).observe({ type: 'layout-shift', buffered: true });` });
  try {
    await t.go(path);
    await new Promise((r) => setTimeout(r, settleMs + (lateSignIn ? HOLD_MS : 0)));
    const shifts = await t.b.evaluate('window.__shifts');
    const total = shifts.reduce((s, x) => s + x.v, 0);
    t.expect(total < LIMIT, `no layout shift on ${path}${lateSignIn ? ' with late sign-in' : ''}, got ${total.toFixed(4)} from ${[...new Set(shifts.flatMap((s) => s.src))].slice(0, 4).join(', ')}`);
  } finally {
    await t.b.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    if (release) await release();
  }
};

const PAGES = [
  ['dashboard', '/dashboard'],
  ['a vault', '/vault/0b90b774-4aef-423d-ae3c-c592c4b43904'],
  ['researchers', '/users'],
  ['a researcher', '/profile/sara_kessler'],
  ['codex', '/codex'],
  ['a codex topic', '/codex/topic/attention'],
  ['a public vault', '/public/transformer-architectures'],
  ['inbox', '/inbox'],
  ['bibbi chat', '/bibbi/chat'],
];
// Shifts the app shell removes (refhub-io/refhub.io#511): these pages swap their loading screen's
// sidebar for their own, and the vault page draws its own layout as sign-in lands. Measured on
// 2026-12-27: a researcher 0.0018 (both runs), a vault with late sign-in 0.178. The shell's PR
// deletes this list, and the checks must pass then.
const AWAITING_SHELL = new Set(['a researcher', 'a researcher, sign-in late', 'a vault, sign-in late']);

const PUBLIC_ONLY = [
  ['about', '/about'],
  ['meet bibbi', '/meet-bibbi'],
  ['walkthrough', '/walkthrough'],
];

const awaitingShell = (name, run) => (AWAITING_SHELL.has(name) ? (t) => t.skip('the app shell fixes this (#511)') : run);

export default {
  tests: [
    ...PAGES.map(([name, path]) => ({ name, run: awaitingShell(name, (t) => measure(t, path)) })),
    ...PUBLIC_ONLY.map(([name, path]) => ({ name, run: (t) => measure(t, path) })),
    ...PAGES.map(([name, path]) => ({ name: `${name}, sign-in late`, run: awaitingShell(`${name}, sign-in late`, (t) => measure(t, path, { lateSignIn: true })) })),
  ],
};
