import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PublicVaultTopBar } from './PublicVaultTopBar';

describe('PublicVaultTopBar', () => {
  it('links home and labels the page as a public vault', () => {
    render(<MemoryRouter><PublicVaultTopBar /></MemoryRouter>);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/');
    expect(screen.getByText('public_vault')).toBeInTheDocument();
  });
});
