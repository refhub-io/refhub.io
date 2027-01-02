import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { ProgressiveImage } from './ProgressiveImage';
import manifest from '@/generated/image-manifest.json';

const IDEA = '/assets/bibbi/reading.webp';

describe('ProgressiveImage', () => {
  it('holds the picture\'s exact shape before anything loads, so nothing shifts', () => {
    const { container } = render(<ProgressiveImage src={IDEA} alt="" className="size-28 rounded-full" />);
    const box = container.firstElementChild as HTMLElement;
    expect(box.style.aspectRatio).toBe('1024 / 1024');
    expect(box.className).toContain('size-28');
    expect(box.className).toContain('rounded-full');
  });

  it('shows the blurred placeholder first, then morphs into the picture when it loads', () => {
    const { container } = render(<ProgressiveImage src={IDEA} alt="bibbi with an idea" className="size-28" />);
    const box = container.firstElementChild as HTMLElement;
    const placeholder = container.querySelector('img[aria-hidden="true"]') as HTMLImageElement;
    const picture = container.querySelector('img[alt="bibbi with an idea"]') as HTMLImageElement;
    expect(placeholder.getAttribute('src')).toBe(manifest[IDEA].placeholder);
    expect(box.dataset.loaded).toBe('false');
    fireEvent.load(picture);
    expect(box.dataset.loaded).toBe('true');
  });

  it('offers every generated size, and loads lazily unless it is the main picture', () => {
    const { container, rerender } = render(<ProgressiveImage src={IDEA} alt="x" className="size-28" sizes="112px" />);
    const picture = container.querySelector('img[alt="x"]') as HTMLImageElement;
    expect(picture.getAttribute('srcset')).toContain('/assets/responsive/bibbi/reading-240.webp 240w');
    expect(picture.getAttribute('srcset')).toContain(`${IDEA} 1024w`);
    expect(picture.getAttribute('sizes')).toBe('112px');
    expect(picture.getAttribute('loading')).toBe('lazy');
    rerender(<ProgressiveImage src={IDEA} alt="x" className="size-28" priority />);
    expect(picture.getAttribute('loading')).toBe('eager');
    expect(picture.getAttribute('fetchpriority')).toBe('high');
  });

  it('turns the animation off for people who prefer reduced motion', () => {
    // a picture no other test has shown: one shown before appears at once, with nothing to animate
    const { container } = render(<ProgressiveImage src="/assets/bibbi/laptop.webp" alt="x" className="size-28" />);
    for (const img of container.querySelectorAll('img')) expect(img.className).toContain('motion-reduce:transition-none');
  });

  it('keeps the placeholder if the picture fails to load', () => {
    // a picture no other test has loaded (pictures shown once start sharp)
    const { container } = render(<ProgressiveImage src="/assets/bibbi/laptop.webp" alt="x" className="size-28" />);
    fireEvent.error(container.querySelector('img[alt="x"]') as HTMLImageElement);
    expect((container.firstElementChild as HTMLElement).dataset.loaded).toBe('false');
  });

  it('warns about a picture missing from the manifest, and still shows it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = render(<ProgressiveImage src="/assets/nope.webp" alt="nope" className="size-10" />);
    expect(container.querySelector('img[alt="nope"]')?.getAttribute('src')).toBe('/assets/nope.webp');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
  it('starts sharp for a picture already shown once this session (bibbi on every chat message)', () => {
    const CURIOUS = '/assets/bibbi/curious.webp';
    const first = render(<ProgressiveImage src={CURIOUS} alt="a" className="size-10" />);
    fireEvent.load(first.container.querySelector('img[alt="a"]') as HTMLImageElement);
    const second = render(<ProgressiveImage src={CURIOUS} alt="b" className="size-10" />);
    expect((second.container.firstElementChild as HTMLElement).dataset.loaded).toBe('true');
  });

  it('a picture already loaded when it first appears (preloaded, cached) shows at once, without the morph', () => {
    const complete = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'complete');
    const natural = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'naturalWidth');
    Object.defineProperty(HTMLImageElement.prototype, 'complete', { configurable: true, get: () => true });
    Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => 600 });
    try {
      const { container } = render(<ProgressiveImage src="/assets/bibbi/curious.webp" alt="bibbi curious" priority />);
      const picture = container.querySelector('img:not([aria-hidden])') as HTMLImageElement;
      expect(picture.className).toContain('opacity-100');
      expect(picture.className).not.toContain('transition-');
      expect((container.firstElementChild as HTMLElement).dataset.loaded).toBe('true');
    } finally {
      if (complete) Object.defineProperty(HTMLImageElement.prototype, 'complete', complete);
      if (natural) Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', natural);
    }
  });
});
