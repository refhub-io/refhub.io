// vault_analytics is a vault's tool: all_papers (the Dashboard) doesn't offer it (button, shortcut, dialog).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('all_papers', () => {
  it('has no vault analytics', () => {
    const src = readFileSync('src/pages/Dashboard.tsx', 'utf8');
    expect(src).not.toMatch(/onOpenGraph|CollectionAnalytics/);
  });
});
