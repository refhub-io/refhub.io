import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/lib/googleDrive', async (orig) => ({
  ...(await orig<typeof import('@/lib/googleDrive')>()),
  fetchGoogleDriveStatus: vi.fn(() => new Promise(() => {})), // still loading
}));
vi.mock('@/hooks/useSessionToken', () => ({ useSessionToken: (t: string | undefined) => ({ tokenRef: { current: t }, hasToken: Boolean(t) }) }));

import { GoogleDriveSettingsPanel } from './GoogleDriveSettingsPanel';

describe('GoogleDriveSettingsPanel while it loads', () => {
  it('shimmers in the shape of the loaded card, so nothing moves when it arrives', () => {
    render(<GoogleDriveSettingsPanel accessToken="tok" />);
    const region = screen.getByRole('status');
    expect(region).toHaveTextContent('loading drive link status');
    // the card's own title and description, as when loaded
    expect(screen.getByText('google_drive_storage')).toBeInTheDocument();
    expect(screen.getByText(/writes pdfs into a managed drive folder/)).toBeInTheDocument();
    // placeholders for the badges, the notice, the two status boxes and the buttons
    expect(document.querySelectorAll('.animate-shimmer').length).toBeGreaterThanOrEqual(5);
    expect(document.querySelector('.animate-spin')).toBeNull();
  });
});
