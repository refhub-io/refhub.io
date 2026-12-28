// The app shell (#511) draws the frame, so no page draws a sidebar, its room or a loading frame of its
// own, and none waits for sign-in itself: the shell does, once, before any layout that depends on
// sign-in (drawn signed-out first, pages jumped sideways when the user arrived: #510, #512).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const app = read('src/App.tsx');
// The pages inside <Route element={<AppShell />}>, by their component names.
const shellStart = app.indexOf('<Route element={<AppShell />}>') + '<Route element={<AppShell />}>'.length;
const shellBlock = app.slice(shellStart, app.indexOf('</Route>', app.indexOf('<Route element={<AppShell />}>')));
const inShell = [...new Set([...shellBlock.matchAll(/<([A-Z]\w+) \/>/g)].map((m) => m[1]))];
const FILES: Record<string, string> = { PublicVault: 'PublicVaultSimple' };

describe('pages inside the app shell', () => {
  it('are found (the check would pass vacuously otherwise)', () => {
    expect(inShell.length).toBeGreaterThanOrEqual(12);
  });

  it.each(inShell)('%s draws no sidebar, room or loading frame, and doesn\'t wait for sign-in itself', (name) => {
    const src = read(`src/pages/${FILES[name] ?? name}.tsx`);
    expect(src).not.toMatch(/SidebarDndBoundary|<Sidebar\b|PageLoadingShell/);
    expect(src).not.toMatch(/lg:pl-72/);
    expect(src).not.toMatch(/loading: authLoading/);
  });

  it('the shell waits for sign-in before drawing any layout', () => {
    expect(read('src/components/layout/AppShell.tsx')).toMatch(/if \(loading\) return <PageLoader message="loading_refhub" fullScreen \/>;/);
  });
});

describe('public pages signed out', () => {
  it.each(['PublicVaultSimple', 'CodexTopic'])('%s shows no menu button without a sidebar to open', (page) => {
    const src = read(`src/pages/${page}.tsx`);
    expect(src).not.toMatch(/onMobileMenuOpen=\{openMobileMenu\}/);
  });
});
