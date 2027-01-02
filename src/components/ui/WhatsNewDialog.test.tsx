import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { WhatsNewDialog } from './WhatsNewDialog';

describe('WhatsNewDialog', () => {
  it('bibbi celebrates above // whats_new', async () => {
    render(<MemoryRouter><WhatsNewDialog open onOpenChange={vi.fn()} /></MemoryRouter>);
    expect(await screen.findByText('// whats_new')).toBeInTheDocument();
    expect((document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null)).toBe('celebrating');
  });
});
