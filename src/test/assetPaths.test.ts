// Artwork lives under public/assets/ (refhub-io/refhub.io#447), so asset folders never clash with
// app routes such as /bibbi. public/email/ stays put: sent emails and the auth email templates load
// those images by URL. This guards both: no source points at the old root folders, and every
// /assets/ path a source names exists.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const sources = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : sources(path);
  return /\.(tsx?|mjs)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
});
const files = [...sources(join(ROOT, 'src')), ...sources(join(ROOT, 'scripts'))];

describe('artwork paths', () => {
  it('never point at the old root folders /bibbi/, /chicken/ or /promo/', () => {
    const offenders = files.flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      return [...text.matchAll(/["'`](\/(?:bibbi|chicken|promo)\/[^"'`]*\.(?:webp|png|svg|jpe?g))["'`]/g)].map((m) => `${file}: ${m[1]}`);
    });
    expect(offenders).toEqual([]);
  });

  it('name /assets/ files that exist in public/', () => {
    const missing = files.flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      return [...text.matchAll(/["'`](\/assets\/[^"'`$]+\.(?:webp|png|svg|jpe?g))["'`]/g)]
        .map((m) => m[1])
        .filter((path) => !existsSync(join(ROOT, 'public', path)))
        .map((path) => `${file}: ${path}`);
    });
    expect(missing).toEqual([]);
  });
});
