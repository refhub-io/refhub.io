import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const navigate = vi.fn();
const updateProfile = vi.fn();
const refetch = vi.fn();
let profile: Record<string, unknown>;

vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: () => navigate }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile, updateProfile, refetch }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'new@refhub.test', identities: [] }, session: null }) }));
vi.mock('@/components/profile/ApiKeyManagementPanel', () => ({ ApiKeyManagementPanel: () => null }));
vi.mock('@/components/profile/ProviderKeysPanel', () => ({ ProviderKeysPanel: () => null }));
vi.mock('@/components/profile/LlmKeysPanel', () => ({ LlmKeysPanel: () => null }));
vi.mock('@/components/profile/GoogleDriveSettingsPanel', () => ({ GoogleDriveSettingsPanel: () => null }));

import ProfileEdit from './ProfileEdit';

const renderPage = () => render(<MemoryRouter><ProfileEdit /></MemoryRouter>);

describe('ProfileEdit, saving the profile', () => {
  beforeEach(() => {
    navigate.mockReset();
    updateProfile.mockReset().mockResolvedValue({ error: null });
    refetch.mockReset().mockResolvedValue({});
  });

  it('a new user finishing setup goes straight to their library', async () => {
    profile = { id: 'p1', user_id: 'u1', username: '', display_name: 'New Person', bio: '', is_setup: false };
    renderPage();
    fireEvent.change(screen.getByLabelText('username'), { target: { value: 'new_person' } });
    fireEvent.click(screen.getByRole('button', { name: /save_profile/ }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/', { replace: true }));
    expect(updateProfile).toHaveBeenCalledWith(expect.objectContaining({ username: 'new_person', is_setup: true }), expect.anything());
  });

  it('someone editing a set-up profile stays in settings', async () => {
    profile = { id: 'p1', user_id: 'u1', username: 'old_hand', display_name: 'Old Hand', bio: '', is_setup: true };
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /save_profile/ }));
    await waitFor(() => expect(refetch).toHaveBeenCalled());
    expect(navigate).not.toHaveBeenCalled();
  });

  it('a failed save keeps a new user on setup', async () => {
    profile = { id: 'p1', user_id: 'u1', username: '', display_name: 'New Person', bio: '', is_setup: false };
    updateProfile.mockResolvedValue({ error: new Error('username taken') });
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /save_profile/ }));
    await waitFor(() => expect(updateProfile).toHaveBeenCalled());
    expect(navigate).not.toHaveBeenCalled();
  });
});
