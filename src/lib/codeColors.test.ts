import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Code blocks in help, guides and bibbi (rehype-highlight) colour their tokens from the theme in
// src/index.css. Each token colour must read on the block's background (--muted) in both themes.
const css = readFileSync('src/index.css', 'utf8');

function tokens(selector: ':root' | '.dark') {
  const start = css.indexOf(`  ${selector} {`);
  const body = css.slice(start, css.indexOf('\n  }', start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const light = tokens(':root');
const dark = { ...light, ...tokens('.dark') };

function hsl(vars: Record<string, string>, name: string): [number, number, number] {
  let v = vars[name];
  for (let i = 0; v?.startsWith('var(') && i < 10; i++) v = vars[v.slice(6, -1)];
  const [h, s, l] = v.split(/\s+/).map((x) => parseFloat(x));
  return [h, s / 100, l / 100];
}
function rgb([h, s, l]: [number, number, number]) {
  const f = (n: number) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}
const lum = (c: number[]) => { const [r, g, b] = c.map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
function contrast(vars: Record<string, string>, fg: string, alpha: number) {
  const bg = rgb(hsl(vars, 'muted'));
  const mixed = rgb(hsl(vars, fg)).map((c, i) => c * alpha + bg[i] * (1 - alpha));
  const [a, b] = [lum(mixed), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

const rules = [...css.matchAll(/((?:\.hljs-[\w-]+,?\s*)+)\{[^}]*?color:\s*hsl\(var\(--([\w-]+)\)(?:\s*\/\s*([\d.]+))?\)/g)]
  .map((m) => ({ selectors: m[1].trim(), token: m[2], alpha: m[3] ? Number(m[3]) : 1 }));

describe('code highlight colours', () => {
  it('finds the rules', () => expect(rules.length).toBeGreaterThanOrEqual(5));

  it.each(rules)('$selectors read on code blocks in light and dark (4.5:1)', ({ token, alpha }) => {
    expect(contrast(light, token, alpha)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark, token, alpha)).toBeGreaterThanOrEqual(4.5);
  });

  it('none use the error colour: a placeholder is not an error', () => {
    expect(rules.filter((r) => r.token === 'destructive').map((r) => r.selectors)).toEqual([]);
  });
});
