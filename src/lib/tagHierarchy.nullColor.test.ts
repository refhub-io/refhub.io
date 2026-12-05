import { describe, expect, it } from 'vitest';
import { getHierarchicalColor } from './tagHierarchy';
import { DEFAULT_TAG_COLOR } from './tagColors';
import type { Tag } from '@/types/database';

// Tags made through the API or CLI can be saved without a colour (tags.color is nullable); opening
// a paper with one crashed the page ("can't access property startsWith, e is null").
const tag = (over: Partial<Tag>) => ({ id: 't', name: 'n', color: null, parent_id: null, user_id: 'u', vault_id: 'v', created_at: '', ...over }) as unknown as Tag & { depth: number };

describe('getHierarchicalColor with a tag that has no colour', () => {
  it('gives a root tag the default colour instead of crashing', () => {
    expect(getHierarchicalColor(tag({}), [])).toBe(DEFAULT_TAG_COLOR);
  });

  it('gives a child of a colourless root the default colour', () => {
    const root = tag({ id: 'root' });
    const child = Object.assign(tag({ id: 'child', parent_id: 'root' }), { depth: 1 });
    expect(() => getHierarchicalColor(child, [root, child])).not.toThrow();
    expect(getHierarchicalColor(child, [root, child])).toBe(DEFAULT_TAG_COLOR);
  });

  it('still varies a coloured parent for its children', () => {
    const root = tag({ id: 'root', color: '#ef4444' });
    const child = Object.assign(tag({ id: 'child', parent_id: 'root' }), { depth: 1 });
    expect(getHierarchicalColor(child, [root, child])).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
