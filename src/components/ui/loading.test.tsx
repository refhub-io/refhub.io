import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { LoadingSpinner, PageLoader } from './loading';

describe('LoadingSpinner', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders as text (not a CSS animate-spin ring) so it cannot visually freeze mid-rotation', () => {
    const { container } = render(<LoadingSpinner />);
    expect(container.querySelector('.animate-spin')).toBeNull();
    expect(container.textContent).toMatch(/loading/);
  });

  it('cycles through different words over time, driven by React state rather than CSS animation', () => {
    render(<LoadingSpinner />);
    const first = screen.getByText(/^[a-z]+\.*$/).textContent;

    act(() => {
      vi.advanceTimersByTime(1600);
    });

    const second = screen.getByText(/^[a-z]+\.*$/).textContent;
    expect(second).not.toEqual(first);
  });

  it('keeps a slot for three dots, so text next to it never jitters as the dots change', () => {
    const { container } = render(<LoadingSpinner />);
    const dots = container.querySelector('[data-spinner-dots]') as HTMLSpanElement;
    expect(dots.style.width).toBe('3ch');
    expect(dots.className).toMatch(/inline-block/);
    expect((container.firstChild as HTMLSpanElement).style.width).toBe('');
  });

  it('with fixedWidth keeps one width while its words and dots change, so a centred loader never slides', () => {
    const { container } = render(<LoadingSpinner fixedWidth />);
    const root = () => container.firstChild as HTMLSpanElement;
    // "computing..." is the longest text: 9 letters and 3 dots, in a monospace font.
    expect(root().style.width).toBe('12ch');
    expect(root().className).toMatch(/inline-block/);
    const widths = new Set<string>();
    for (let i = 0; i < 24; i++) {
      act(() => { vi.advanceTimersByTime(400); });
      widths.add(root().style.width);
    }
    expect([...widths]).toEqual(['12ch']);
  });

  it('the page loader keeps its spinner at one width', () => {
    const { container } = render(<PageLoader message="loading_vault" />);
    expect((container.querySelector('[data-spinner-dots]')?.parentElement as HTMLSpanElement).style.width).toBe('12ch');
  });

  it('applies the requested variant as a text color class', () => {
    const { container } = render(<LoadingSpinner variant="subtle" />);
    expect(container.querySelector('.text-muted-foreground')).not.toBeNull();
  });
});

describe('PageLoader', () => {
  it('is a status with the spinner and a `// loading_<what>` line', () => {
    render(<PageLoader message="loading_vault" />);
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('// loading_vault');
    expect(status.className).not.toContain('min-h-screen');
  });

  it("doesn't double a message's own // prefix", () => {
    render(<PageLoader message="// loading_profile" />);
    expect(screen.getByRole('status').textContent).not.toContain('// //');
  });

  it('fills the screen before there is a layout', () => {
    render(<PageLoader message="loading_refhub" fullScreen />);
    expect(screen.getByRole('status').className).toContain('min-h-screen');
  });
});

