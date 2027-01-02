import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/index.css', 'utf8');
const phoneWorkspace = css.slice(css.indexOf('@media (max-width: 1023px)'), css.indexOf('/* Keep the feedback control clear'));

describe('back to top on phones (index.css)', () => {
  it('is not hidden in the signed-in workspace: only the bug button is (it lives in the menu there)', () => {
    expect(phoneWorkspace).toMatch(/body:has\(\.workspace-sidebar\) \.bug-report \{\s*display: none;/);
    expect(phoneWorkspace).not.toMatch(/\.scroll-to-top[^{]*\{\s*display: none/);
  });

  it('takes the corner the hidden bug button leaves', () => {
    expect(phoneWorkspace).toMatch(/body:has\(\.workspace-sidebar\) \.scroll-to-top \{\s*bottom: calc\(1rem \+ env\(safe-area-inset-bottom\)\);/);
  });
});
