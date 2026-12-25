import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import manifest from '@/generated/image-manifest.json';

// index.html preloads the landing page's hero picture, so the browser fetches it with the page
// instead of after the app has drawn it (it was the mobile LCP, requested at 2.5 s). The preload is
// a copy of what ProgressiveImage renders: pinned here to the manifest and to Landing's sizes.
const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
const landing = readFileSync(join(process.cwd(), 'src/pages/Landing.tsx'), 'utf8');
const hero = (manifest as Record<string, { srcset: { src: string; width: number }[] }>)['/assets/bibbi/reading.webp'];

describe('the landing hero preload in index.html', () => {
  it('asks for the same picture sizes ProgressiveImage offers', () => {
    const srcset = hero.srcset.map((v) => `${v.src} ${v.width}w`).join(', ');
    expect(html).toContain(`imageSrcset = '${srcset}'`);
  });

  it('uses the sizes the landing page gives the hero', () => {
    const sizes = /src="\/assets\/bibbi\/reading\.webp"\s+sizes="([^"]+)"/.exec(landing)?.[1];
    expect(sizes).toBeTruthy();
    expect(html).toContain(`imageSizes = '${sizes}'`);
  });

  it('only for visitors without a session (signed in, / is the dashboard, which has no hero)', () => {
    expect(html).toMatch(/sb-[^'"]*-auth-token|auth-token/);
    expect(html).toContain("fetchPriority = 'high'");
  });
});
