import { describe, expect, it } from 'vitest';
import type { Tag } from '@/types/database';
import { buildTagTree, countDescendants, flattenTagTree, visibleTags } from './tagHierarchy';

const tag = (id: string, parent_id: string | null = null) => ({ id, name: id, parent_id, color: null, depth: 0 }) as Tag;
const all = flattenTagTree(buildTagTree([
  tag('topics'), tag('attention', 'topics'), tag('sparse-attention', 'attention'), tag('long-context', 'topics'), tag('must-read'),
]));
const names = (query: string, open: string[] = []) => visibleTags(all, query, (id) => open.includes(id)).map((t) => t.name);

describe('visibleTags', () => {
  it('shows only the top level when everything is closed', () => {
    expect(names('')).toEqual(['must-read', 'topics']);
  });

  it('shows a tag only when every tag above it is open', () => {
    expect(names('', ['topics'])).toEqual(['must-read', 'topics', 'attention', 'long-context']);
    expect(names('', ['attention'])).toEqual(['must-read', 'topics']);
  });

  it('finds any part of a name, under its closed parents', () => {
    expect(names('sparse')).toEqual(['topics', 'attention', 'sparse-attention']);
    expect(names('attention')).toEqual(['topics', 'attention', 'sparse-attention']);
  });

  it('ignores case, spaces around it and a leading #', () => {
    expect(names('  #MUST ')).toEqual(['must-read']);
  });

  it('finds nothing for an unknown name', () => {
    expect(names('zzz')).toEqual([]);
  });
});

it('countDescendants counts every level', () => {
  expect(countDescendants(all.find((t) => t.id === 'topics')!)).toBe(3);
  expect(countDescendants(all.find((t) => t.id === 'must-read')!)).toBe(0);
});
