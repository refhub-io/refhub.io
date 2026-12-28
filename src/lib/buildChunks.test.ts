// The build merges chunks under 20 kB into the ones that import them (#511). Split finer, a page's code
// came as ~75 files (one per icon, one per small helper); on a phone each file costs a round trip
// before the page can even ask for its data, and the vault pages drew 2-3 s later.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the build', () => {
  it('merges small chunks, so a page loads a few dozen files rather than dozens of tiny ones', () => {
    const config = readFileSync('vite.config.ts', 'utf8');
    const size = Number(config.match(/experimentalMinChunkSize:\s*([\d_]+)/)?.[1].replaceAll('_', ''));
    expect(size).toBeGreaterThanOrEqual(20_000);
  });
});
