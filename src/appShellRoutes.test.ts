// Pages that use the app shell (useAppShell, useShellDropHandler) work only inside it: outside, they
// throw and take the whole app down, which is what 3.21.0 shipped when "/" drew the Dashboard. This
// reads the route table and checks that every such page is routed inside <AppShell>, and that no page
// routed outside it draws one of them.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const app = readFileSync('src/App.tsx', 'utf8');
const pageFiles = readdirSync('src/pages').filter((f) => f.endsWith('.tsx') && !f.includes('.test.'));
const source = (page: string) => readFileSync(`src/pages/${page}.tsx`, 'utf8');
const shellPages = pageFiles.map((f) => f.replace('.tsx', '')).filter((p) => /\buse(AppShell|ShellDropHandler)\(/.test(source(p)));

// The routes inside <Route element={<AppShell />}> ... its closing </Route>, and the rest.
const open = app.indexOf('<Route element={<AppShell />}>');
const close = app.indexOf('</Route>', open);
const inside = app.slice(open, close);
const outside = app.slice(0, open) + app.slice(close);
const routed = (block: string) => [...block.matchAll(/<Route\b[^>]*element=\{(.*?)\}\s*\/>/g)].flatMap(([, el]) => [...el.matchAll(/<([A-Z]\w*)/g)].map(([, name]) => name));

describe('pages that need the app shell', () => {
  it('there are some, and the route table has a shell layout route', () => {
    expect(shellPages).toContain('Dashboard');
    expect(open).toBeGreaterThan(-1);
    expect(routed(inside)).toContain('Dashboard');
  });

  it('are routed only inside <AppShell>', () => {
    const outsideRoutes = routed(outside);
    for (const page of shellPages) expect(outsideRoutes, `${page} is routed outside the app shell`).not.toContain(page);
  });

  it('are never drawn by a page routed outside <AppShell>', () => {
    const outsidePages = [...new Set(routed(outside))].filter((name) => pageFiles.includes(`${name}.tsx`));
    expect(outsidePages).toContain('Index');
    for (const page of outsidePages) {
      for (const shellPage of shellPages) {
        expect(source(page), `${page} (outside the shell) draws ${shellPage}`).not.toMatch(new RegExp(`<${shellPage}[\\s/>]`));
      }
    }
  });
});
