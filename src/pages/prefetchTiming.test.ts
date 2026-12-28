// The other pages' code is fetched in the background only once the page has settled: on the visitor's
// first interaction, or 10 s after load. Fetching it straight away ran it while the first page was
// still drawing, and phones paid for it (Lighthouse total blocking time, #511).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { whenSettled } from './lazyPages';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('whenSettled', () => {
  it('waits, then runs once 10 s after load', () => {
    const run = vi.fn();
    whenSettled(run);
    vi.advanceTimersByTime(9_000);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_500);
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20_000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs at the first interaction, if that comes sooner, and only once', () => {
    const run = vi.fn();
    whenSettled(run);
    window.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('keydown'));
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20_000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('can be cancelled', () => {
    const run = vi.fn();
    const cancel = whenSettled(run);
    cancel();
    window.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(20_000);
    expect(run).not.toHaveBeenCalled();
  });
});
