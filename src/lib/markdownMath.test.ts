import { describe, expect, it } from 'vitest';
import { normalizeMathBlocks } from './markdownMath';

describe('normalizeMathBlocks', () => {
  it('puts single-line display math on its own fenced lines', () => {
    expect(normalizeMathBlocks('$$x^2$$')).toBe('$$\nx^2\n$$');
  });

  it('keeps the line\'s indentation, so math in a list item stays in it', () => {
    expect(normalizeMathBlocks('- item\n    $$\\int_0^1 x\\,dx$$')).toBe('- item\n    $$\n    \\int_0^1 x\\,dx\n    $$');
  });

  it('leaves fenced code, inline math and two expressions on one line alone', () => {
    expect(normalizeMathBlocks('```\n  $$x$$\n```')).toBe('```\n  $$x$$\n```');
    expect(normalizeMathBlocks('a $x$ b')).toBe('a $x$ b');
    expect(normalizeMathBlocks('$$a$$ and $$b$$')).toBe('$$a$$ and $$b$$');
  });
});
