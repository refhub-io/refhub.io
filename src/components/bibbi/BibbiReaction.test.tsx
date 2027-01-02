import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import manifest from '@/generated/image-manifest.json';
import { BibbiReaction } from './BibbiReaction';
import { BIBBI_REACTIONS, BIBBI_SIZES, type BibbiMood } from './bibbiReactions';

describe('BibbiReaction', () => {
  it('draws bibbi on the rounded pink tile, as the mood asks', () => {
    const { container } = render(<BibbiReaction mood="searching" size="lg" />);
    const tile = container.querySelector('[data-bibbi-reaction]')!;
    expect(tile.getAttribute('data-bibbi-reaction')).toBe('searching');
    expect(tile.className).toContain('bg-[hsl(var(--blush))]');
    expect(tile.className).toMatch(/rounded-\[/);
    expect(tile.className).toContain('size-32');
    // it arrives with a gentle fade and scale, unless the reader asked for less motion
    expect(tile.className).toMatch(/motion-safe:animate-in/);
    expect(tile.querySelector('img[src="/assets/bibbi/reactions/searching.webp"]')).not.toBeNull();
  });

  it('is never small: 96px by default, and no size below it', () => {
    const { container } = render(<BibbiReaction mood="searching" />);
    expect(container.querySelector('[data-bibbi-reaction]')!.className).toContain('size-24');
    expect(Object.keys(BIBBI_SIZES)).toEqual(['md', 'lg', 'xl', 'hero', 'fill']);
  });

  it('is decoration unless given words', () => {
    const { container, rerender } = render(<BibbiReaction mood="sleepy" />);
    const main = () => container.querySelector('img[src="/assets/bibbi/reactions/sleepy.webp"]')!;
    expect(main().getAttribute('alt')).toBe('');
    rerender(<BibbiReaction mood="sleepy" alt="bibbi asleep" />);
    expect(main().getAttribute('alt')).toBe('bibbi asleep');
  });

  it('every mood has its picture, sized by the image build (npm run images:build)', () => {
    for (const mood of Object.keys(BIBBI_REACTIONS) as BibbiMood[]) {
      const src = BIBBI_REACTIONS[mood];
      expect(src).toBe(`/assets/bibbi/reactions/${mood}.webp`);
      expect(existsSync(join(process.cwd(), 'public', src)), src).toBe(true);
      expect((manifest as Record<string, unknown>)[src], `${src} in image-manifest.json`).toBeTruthy();
    }
  });
});
