import { describe, expect, it } from 'vitest';
import { citationPattern, citedItemIds } from './citations';

describe('citations', () => {
  it('finds marked paper ids, with or without a place', () => {
    expect(citedItemIds('a [[item:abc-1]] b [[item:def2|p.6]] c [[item:bad id]]')).toEqual(['abc-1', 'def2']);
  });
  it('gives the place as group 2, and a fresh matcher every time', () => {
    const [match] = 'x [[item:abc|§ 3]]'.matchAll(citationPattern());
    expect(match[2]).toBe('§ 3');
    const first = citationPattern();
    first.exec('[[item:a]] [[item:b]]');
    expect(citationPattern().lastIndex).toBe(0);
  });
});
