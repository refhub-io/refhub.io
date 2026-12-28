import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { Skeleton } from './skeleton';

describe('Skeleton', () => {
  it('shimmers: a light band sweeps across it, and it stands still for people who ask for less motion', () => {
    const { container } = render(<Skeleton className="h-4 w-20" />);
    const el = container.firstElementChild!;
    expect(el.className).toMatch(/\banimate-shimmer\b/);
    expect(el.className).toMatch(/motion-reduce:animate-none/);
    expect(el.className).toMatch(/\bh-4\b/);
  });

  it('is hidden from screen readers: the loading region around it says what is loading', () => {
    const { container } = render(<Skeleton />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });
});
