import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { PromoVideoPlayer } from './PromoVideoPlayer';

const POSTER = '/assets/promo/bibbi/dark/wide-poster.jpg';

describe('PromoVideoPlayer poster', () => {
  it('shows the poster as a progressive picture (blurred placeholder first) until the video plays', () => {
    const { container } = render(<PromoVideoPlayer src="/assets/promo/bibbi/dark/wide.mp4" poster={POSTER} />);
    const poster = container.querySelector('[data-promo-poster]') as HTMLElement;
    expect(poster).toBeTruthy();
    expect(poster.querySelector('img[aria-hidden="true"]')?.getAttribute('src')).toMatch(/^data:image\/webp;base64,/);
    expect(container.querySelector('video')?.hasAttribute('poster')).toBe(false);
    fireEvent.play(container.querySelector('video') as HTMLVideoElement);
    expect(poster.className).toContain('opacity-0');
  });
});

describe('PromoVideoPlayer sound', () => {
  it('starts muted by default (the promo clips), and with sound when asked (the narrated walkthrough)', () => {
    const muted = render(<PromoVideoPlayer src="/a.mp4" poster={POSTER} />);
    expect((muted.container.querySelector('video') as HTMLVideoElement).muted).toBe(true);
    const loud = render(<PromoVideoPlayer src="/b.mp4" poster={POSTER} startMuted={false} />);
    expect((loud.container.querySelector('video') as HTMLVideoElement).muted).toBe(false);
  });
});
