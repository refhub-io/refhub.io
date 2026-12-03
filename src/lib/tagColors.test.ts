import { describe, it, expect, vi, afterEach } from 'vitest';
import { TAG_COLORS, randomTagColor } from './tagColors';

describe('randomTagColor', () => {
  afterEach(() => vi.restoreAllMocks());

  it('picks from the whole palette, first to last', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(randomTagColor()).toBe(TAG_COLORS[0]);
    vi.spyOn(Math, 'random').mockReturnValue(0.9999);
    expect(randomTagColor()).toBe(TAG_COLORS[TAG_COLORS.length - 1]);
  });
});
