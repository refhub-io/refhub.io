import { describe, expect, it } from 'vitest';
import { md5 } from './md5';

describe('md5', () => {
  it('matches the standard vectors, over UTF-8', () => {
    expect(md5('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5('The quick brown fox jumps over the lazy dog')).toBe('9e107d9d372bb6826bd81d3542a419d6');
    expect(md5('a'.repeat(1000))).toBe('cabe45dcc9ae5b66ba86600cca6b8ba8');
    // Postgres md5 of a jsonb text with non-ASCII characters
    expect(md5('"Ünïcode \\"q\\"\\n\\ttab\\\\"')).toBe('43a4ed1848080c8e3e2fe15c0d50fda3');
  });
});
