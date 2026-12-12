import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { Vault } from '@/types/database';
import { VaultAccessErrorScreen, VaultNotFoundScreen, VaultRequestAccessScreen, VaultRequestPendingScreen } from './VaultAccessScreens';

const vault = { id: 'v-1', name: 'Protected vault', description: 'About Graphs' } as Vault;

describe('VaultAccessScreens (#266)', () => {
  it('offers a retry when the check failed', () => {
    const onRetry = vi.fn();
    render(<VaultAccessErrorScreen signedIn onBack={vi.fn()} onRetry={onRetry} />);
    fireEvent.click(screen.getByText('retry'));
    expect(onRetry).toHaveBeenCalled();
    expect(screen.getByText('back_to_dashboard')).toBeInTheDocument();
  });

  it('goes back home when signed out', () => {
    const onBack = vi.fn();
    render(<VaultNotFoundScreen signedIn={false} onBack={onBack} />);
    fireEvent.click(screen.getByText('back_to_home'));
    expect(onBack).toHaveBeenCalled();
  });

  it('says a request is pending', () => {
    render(<VaultRequestPendingScreen signedIn onBack={vi.fn()} />);
    expect(screen.getByText('request_pending')).toBeInTheDocument();
  });

  it('shows a protected vault and asks for access', () => {
    const onRequest = vi.fn();
    const { rerender } = render(<VaultRequestAccessScreen vault={vault} signedIn onBack={vi.fn()} hasPendingRequest={false} onRequest={onRequest} />);
    expect(screen.getByText('Protected vault')).toBeInTheDocument();
    expect(screen.getByText('// about graphs')).toBeInTheDocument();
    fireEvent.click(screen.getByText('request_access'));
    expect(onRequest).toHaveBeenCalled();
    rerender(<VaultRequestAccessScreen vault={vault} signedIn onBack={vi.fn()} hasPendingRequest onRequest={onRequest} />);
    expect(screen.getByText('request_pending').closest('button')).toBeDisabled();
    rerender(<VaultRequestAccessScreen vault={vault} signedIn={false} onBack={vi.fn()} hasPendingRequest={false} onRequest={onRequest} />);
    expect(screen.getByText('sign_in_to_request_access')).toBeInTheDocument();
  });
});
