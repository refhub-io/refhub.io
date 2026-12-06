import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { importWithReload, isChunkLoadError, reloadForNewVersion } from '@/lib/chunkReload';
import { ErrorBoundary } from './ErrorBoundary';

const reload = vi.fn();
beforeEach(() => {
  sessionStorage.clear();
  reload.mockReset();
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
});
afterEach(() => vi.restoreAllMocks());

describe('isChunkLoadError', () => {
  it("recognizes each browser's failed dynamic import", () => {
    for (const message of [
      'error loading dynamically imported module: https://refhub.io/assets/RelationshipGraph-WUvS-Ro1.js', // Firefox
      'Failed to fetch dynamically imported module: https://refhub.io/assets/x.js', // Chrome
      'Importing a module script failed.', // Safari
    ]) expect(isChunkLoadError(new TypeError(message)), message).toBe(true);
    expect(isChunkLoadError(new TypeError("can't access property 'x' of undefined"))).toBe(false);
  });
});

describe('reloadForNewVersion', () => {
  it('reloads once, and not again within a minute', () => {
    expect(reloadForNewVersion()).toBe(true);
    expect(reloadForNewVersion()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('importWithReload', () => {
  it('reloads for a stale chunk, and passes other errors on', async () => {
    const stale = importWithReload(() => Promise.reject(new TypeError('error loading dynamically imported module: /a.js')));
    void stale();
    await new Promise((r) => setTimeout(r, 0));
    expect(reload).toHaveBeenCalledTimes(1);
    await expect(importWithReload(() => Promise.reject(new Error('boom')))()).rejects.toThrow('boom');
  });
});

describe('ErrorBoundary', () => {
  const Throw = ({ error }: { error: Error }) => { throw error; };

  it('shows a reload message instead of an empty screen', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary><Throw error={new Error('boom')} /></ErrorBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent('// something_went_wrong');
    expect(screen.getByRole('button', { name: /reload/ })).toBeInTheDocument();
  });

  it('for a chunk from an older build, says so and reloads once', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary variant="panel"><Throw error={new TypeError('error loading dynamically imported module: /a.js')} /></ErrorBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent('// a_new_version_is_available');
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
