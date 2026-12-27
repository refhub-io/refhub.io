// A page that changes its layout for signed-in users (the sidebar, and the room for it) must wait
// until sign-in is known before drawing: drawn signed-out first, it jumps sideways when the user
// arrives (the e2e layout check on /codex, 0.21). Researchers and profiles did; this pins all of them.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(__dirname);
const pages = readdirSync(dir).filter((f) => f.endsWith('.tsx') && !f.includes('.test.'));
const layoutFollowsSignIn = (src: string) => /user \? ['"]lg:pl-72['"]/.test(src);

describe('pages whose layout follows sign-in', () => {
  const found = pages.filter((f) => layoutFollowsSignIn(readFileSync(join(dir, f), 'utf8')));

  it('are found (the check would pass vacuously otherwise)', () => {
    expect(found.length).toBeGreaterThanOrEqual(5);
  });

  it.each(found)('%s waits for sign-in before drawing', (file) => {
    const src = readFileSync(join(dir, file), 'utf8');
    expect(src, `${file}: read loading from useAuth`).toMatch(/loading: authLoading\b/);
    expect(src, `${file}: return the loading shell while sign-in is unknown`).toMatch(/if \(authLoading\)\s*\{?\s*return <PageLoadingShell/);
  });
});
