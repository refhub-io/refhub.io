import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ProgressiveRemoteImage } from './ProgressiveRemoteImage';

const fallback = <span data-testid="fallback">AC</span>;

describe('ProgressiveRemoteImage (a picture from someone else\'s URL, e.g. an avatar)', () => {
  it('shows the fallback blurred while the picture loads, then morphs the picture in', () => {
    const { container } = render(<ProgressiveRemoteImage src="https://example.org/a.png" alt="Alex" fallback={fallback} className="size-16" />);
    const box = container.firstElementChild as HTMLElement;
    expect(box.dataset.state).toBe('loading');
    expect(screen.getByTestId('fallback').parentElement?.className).toContain('blur');
    const img = screen.getByAltText('Alex') as HTMLImageElement;
    expect(img.getAttribute('loading')).toBe('lazy');
    fireEvent.load(img);
    expect(box.dataset.state).toBe('loaded');
    expect(img.className).toContain('opacity-100');
  });

  it('falls back to the sharp fallback when the URL fails', () => {
    const { container } = render(<ProgressiveRemoteImage src="https://example.org/broken.png" alt="Alex" fallback={fallback} className="size-16" />);
    fireEvent.error(screen.getByAltText('Alex'));
    expect((container.firstElementChild as HTMLElement).dataset.state).toBe('failed');
    expect(screen.getByTestId('fallback').parentElement?.className).not.toContain('blur');
    expect(screen.queryByAltText('Alex')).toBeNull();
  });

  it('keeps its size from the first frame and respects reduced motion', () => {
    const { container } = render(<ProgressiveRemoteImage src="https://example.org/a.png" alt="Alex" fallback={fallback} className="size-16 rounded-xl" />);
    expect((container.firstElementChild as HTMLElement).className).toContain('size-16');
    expect(screen.getByAltText('Alex').className).toContain('motion-reduce:transition-none');
  });
});
