import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const navigate = vi.fn();
const signUp = vi.fn();
const showToast = vi.fn();
const getUser = vi.fn();
const ensureProfileExists = vi.fn();

vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: () => navigate }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ signUp, signIn: vi.fn(), signInWithGoogle: vi.fn(), signInWithGitHub: vi.fn() }) }));
vi.mock('@/lib/toast', () => ({ showToast: (...args: unknown[]) => showToast(...args) }));
vi.mock('@/lib/profile', () => ({ ensureProfileExists: (...args: unknown[]) => ensureProfileExists(...args) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: () => getUser(), getSession: () => Promise.resolve({ data: { session: null } }) } },
}));

import Auth from './Auth';
// the shared site header and footer open the help center
vi.mock('@/contexts/KeyboardContext', () => ({ useKeyboardContext: () => ({ openHelpOverlay: () => {} }) }));

async function submitSignUp() {
  render(<MemoryRouter><Auth /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: /create one|sign.?up|create_account/i }));
  fireEvent.change(screen.getByLabelText('display_name'), { target: { value: 'New Person' } });
  fireEvent.change(screen.getByLabelText('email'), { target: { value: 'new@refhub.test' } });
  fireEvent.change(screen.getByLabelText('password'), { target: { value: 'Str0ng!Passw0rd' } });
  fireEvent.click(screen.getByRole('button', { name: /create_account/ }));
}

describe('Auth, creating an account', () => {
  beforeEach(() => {
    navigate.mockReset(); signUp.mockReset(); showToast.mockReset(); ensureProfileExists.mockReset();
    // Before the email link is clicked there is no session, and getUser says so.
    getUser.mockReset().mockResolvedValue({ data: { user: null }, error: new Error('Auth session missing!') });
  });

  it('when the email has to be confirmed first, goes on to the next steps without an error', async () => {
    signUp.mockResolvedValue({ error: null, user: { id: 'u1' }, session: null });
    await submitSignUp();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/signup-next-steps'));
    expect(showToast).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  it('when sign-up signs the user in straight away, sets up the profile and goes on', async () => {
    const user = { id: 'u1', email: 'new@refhub.test' };
    signUp.mockResolvedValue({ error: null, user, session: { access_token: 't', user } });
    ensureProfileExists.mockResolvedValue({ is_setup: false });
    await submitSignUp();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/profile-edit', { replace: true }));
    expect(ensureProfileExists).toHaveBeenCalledWith(user);
    expect(showToast).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  it('signing up, bibbi at the keypad fades in where the laptop was; signing in, the laptop', () => {
    render(<MemoryRouter><Auth /></MemoryRouter>);
    const pin = () => document.querySelector('[data-bibbi-reaction="authentication-pin"]')!.closest('[data-hero]')!;
    const laptop = () => document.querySelector('img[src="/assets/bibbi/laptop.webp"]')!.closest('[data-hero]')!;
    expect(laptop().className).toContain('opacity-100');
    expect(pin().className).toContain('opacity-0');
    expect(pin().getAttribute('aria-hidden')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /create one|sign.?up|create_account/i }));
    expect(pin().className).toContain('opacity-100');
    expect(laptop().className).toContain('opacity-0');
    expect(pin().className).toMatch(/motion-safe:transition/);
  });

  it('keeps create_account disabled until the password passes the checks, and says why', () => {
    render(<MemoryRouter><Auth /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /create one|sign.?up|create_account/i }));
    const create = () => screen.getByRole('button', { name: /create_account/ });
    expect(create()).toBeDisabled();
    expect(screen.getByText(/pass the password checks/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('password'), { target: { value: 'weakpass' } });
    expect(create()).toBeDisabled();

    fireEvent.change(screen.getByLabelText('password'), { target: { value: 'Str0ng!Passw0rd' } });
    expect(create()).toBeEnabled();
    expect(screen.queryByText(/pass the password checks/)).not.toBeInTheDocument();
  });

  it('signing in is not held back by the strength check', () => {
    render(<MemoryRouter><Auth /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('password'), { target: { value: 'x' } });
    expect(screen.getByRole('button', { name: /^sign_in/ })).toBeEnabled();
  });
});
