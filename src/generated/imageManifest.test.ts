import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import manifest from './image-manifest.json';
// @ts-expect-error -- a plain .mjs script, not part of the typed app
import { sourcePictures } from '../../scripts/build-images.mjs';

describe('image manifest', () => {
  it('covers every picture, so a new one needs `npm run images:build`', () => {
    expect(Object.keys(manifest).sort()).toEqual(sourcePictures());
  });
  it('lists only files that exist, each with a size and a placeholder', () => {
    for (const [src, entry] of Object.entries(manifest)) {
      expect(entry.width, src).toBeGreaterThan(0);
      expect(entry.placeholder.startsWith('data:image/webp;base64,'), src).toBe(true);
      for (const variant of entry.srcset) expect(existsSync(join(process.cwd(), 'public', variant.src)), variant.src).toBe(true);
    }
  });
});
