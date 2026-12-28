// At startup with a saved session, the signed-in shell and the page's own code load together, not
// one after the other (#511: a lazy shell made phones wait for it before the page's code started).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const preloadPage = vi.hoisted(() => vi.fn());
vi.mock('@/pages/lazyPages', () => ({ preloadPage }));
vi.mock('./SignedInShell', () => ({ default: () => null }));
import { SHELL_PAGES, preloadSignedInStart } from './shellPreload';

afterEach(() => { localStorage.clear(); preloadPage.mockReset(); });

describe('preloadSignedInStart', () => {
  it('with a saved session on a shell page, starts that page\'s code', () => {
    localStorage.setItem('sb-127-auth-token', '{}');
    preloadSignedInStart('/vault/abc');
    expect(preloadPage).toHaveBeenCalledWith('VaultDetail');
  });

  it('signed out, or off the shell, loads nothing early', () => {
    preloadSignedInStart('/vault/abc');
    localStorage.setItem('sb-127-auth-token', '{}');
    preloadSignedInStart('/about');
    expect(preloadPage).not.toHaveBeenCalled();
  });

  it('knows every page inside the shell in App.tsx', () => {
    const app = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
    const start = app.indexOf('<Route element={<AppShell />}>');
    const block = app.slice(start, app.indexOf('</Route>', start));
    const routes = [...block.matchAll(/<Route path="([^"]+)" element=\{.*?<([A-Z]\w+) \/>/g)].map((m) => [m[1], m[2]]);
    expect(routes.length).toBeGreaterThanOrEqual(13);
    expect([...SHELL_PAGES].map(([p, n]) => [p, n]).sort()).toEqual(routes.sort());
  });
});
