import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { copyrightLine } from './copyright';

afterEach(() => vi.useRealTimers());

describe('copyrightLine', () => {
  it('is this year, never a year typed in', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2031-03-04T12:00:00'));
    expect(copyrightLine()).toBe('© 2031 refhub.io');
  });

  it('is the one source for every footer: no year written into the sidebar or the site footer', () => {
    for (const file of ['src/components/layout/Sidebar.tsx', 'src/components/landing/SiteFooter.tsx']) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).toContain('copyrightLine()');
      expect(source, file).not.toMatch(/(©|&copy;)\s*(\d{4}|\{)/);
    }
  });
});
