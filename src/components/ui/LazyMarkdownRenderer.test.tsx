import { beforeAll, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LazyMarkdownRenderer } from './LazyMarkdownRenderer';

// Imported once up front: transforming the renderer's dependencies cold takes longer than a
// test should wait. The lazy component still suspends on its first render.
beforeAll(async () => {
  await import('./MarkdownRenderer');
}, 30_000);

describe('LazyMarkdownRenderer (#236)', () => {
  it('shows the text as written at once, then the rendered Markdown', async () => {
    const { container } = render(<LazyMarkdownRenderer compact>{'## Heading\n\nsome **bold** text'}</LazyMarkdownRenderer>);
    // Before the renderer arrives: the raw text, not a blank space.
    expect(container.textContent).toContain('some **bold** text');
    expect((await screen.findByText('Heading')).closest('h2')).not.toBeNull();
    expect(screen.getByText('bold').tagName).toBe('STRONG');
  });
});
