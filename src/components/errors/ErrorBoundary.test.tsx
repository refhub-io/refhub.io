import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary';

vi.mock('@/lib/chunkReload', () => ({ isChunkLoadError: (e: Error) => e.message === 'chunk', reloadForNewVersion: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn() } }));

const Boom = ({ message }: { message: string }) => { throw new Error(message); };
const shown = (message: string, variant?: 'page' | 'panel') => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { container } = render(<ErrorBoundary variant={variant}><Boom message={message} /></ErrorBoundary>);
  return container.querySelector('img');
};

describe('ErrorBoundary', () => {
  it('shows bibbi melting, on the pink tile, above "something went wrong", at a fixed size so nothing shifts as it loads', () => {
    const img = shown('render failed')!;
    expect(img.getAttribute('src')).toBe('/assets/bibbi/reactions/overwhelmed-melting.webp');
    expect(img.closest('[data-bibbi-reaction]')!.getAttribute('data-bibbi-reaction')).toBe('overwhelmed-melting');
    expect(img.getAttribute('width')).toBe('144');
    expect(img.getAttribute('height')).toBe('144');
    expect(img).toHaveAttribute('alt', '');
  });

  it('shows bibbi with a lightbulb when a new version is available', () => {
    expect(shown('chunk')!.getAttribute('src')).toBe('/assets/bibbi/reactions/lightbulb-idea.webp');
  });

  it('inside a panel, bibbi at 96px: never small', () => {
    expect(shown('render failed', 'panel')!.getAttribute('width')).toBe('96');
  });

  it("is a plain image of the static file: the error may come from code that couldn't load", async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('src/components/errors/ErrorBoundary.tsx', 'utf8')).not.toMatch(/ProgressiveImage|lazy\(/);
  });
});
