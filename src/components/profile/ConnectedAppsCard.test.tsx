// Connected apps (refhub-io/.netlify#102): chat apps a user approved on the consent page. Each is an API
// key made for that app; disconnecting revokes it.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConnectedAppsCard } from './ConnectedAppsCard';
import type { ApiKeyRecord } from '@/lib/apiKeys';

const app = (over: Partial<ApiKeyRecord> = {}): ApiKeyRecord => ({
  id: 'k1', label: 'Claude via claude.ai (connected app)', description: null, keyPrefix: 'rhk_abc', scopes: ['vaults:read', 'vaults:write'],
  expiresAt: null, revokedAt: null, lastUsedAt: null, createdAt: '2026-12-27T10:00:00Z', vaultIds: [], oauthClientId: 'rhc_1', ...over,
});

describe('ConnectedAppsCard', () => {
  it('lists each app by name and return host, with what it may do', () => {
    render(<ConnectedAppsCard apps={[app(), app({ id: 'k2', label: 'ChatGPT via chatgpt.com (connected app)', scopes: ['vaults:read'], vaultIds: ['v1', 'v2'] })]} onDisconnect={vi.fn()} />);
    expect(screen.getByText('Claude')).toBeInTheDocument();
    expect(screen.getByText('claude.ai')).toBeInTheDocument();
    expect(screen.getByText('ChatGPT')).toBeInTheDocument();
    expect(screen.getByText(/read and write/i)).toBeInTheDocument();
    expect(screen.getByText(/2 vaults/i)).toBeInTheDocument();
  });

  it('disconnecting asks first, then revokes that app’s key', async () => {
    const onDisconnect = vi.fn().mockResolvedValue(undefined);
    render(<ConnectedAppsCard apps={[app()]} onDisconnect={onDisconnect} />);
    fireEvent.click(screen.getByRole('button', { name: /disconnect/i }));
    const dialog = await screen.findByRole('alertdialog');
    expect(onDisconnect).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: /^disconnect$/i }));
    await waitFor(() => expect(onDisconnect).toHaveBeenCalledWith(expect.objectContaining({ id: 'k1' })));
  });

  it('none yet: says how to connect one, with refhub’s MCP address', () => {
    render(<ConnectedAppsCard apps={[]} onDisconnect={vi.fn()} mcpUrl="https://api.test/mcp" />);
    expect(screen.getByText('// no_connected_apps')).toBeInTheDocument();
    expect((document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null)).toBe('smiling');
    expect(screen.getByText('https://api.test/mcp')).toBeInTheDocument();
  });
});

describe('ConnectedAppsCard directory listings', () => {
  it('shows each chat app directory: a link once it is live, disabled and marked pending until then', () => {
    render(<ConnectedAppsCard apps={[]} onDisconnect={vi.fn()} listings={[
      { app: 'claude', url: 'https://claude.example/refhub' },
      { app: 'chatgpt', url: null },
    ]} />);
    expect(screen.getByRole('link', { name: /add to claude/i })).toHaveAttribute('href', 'https://claude.example/refhub');
    // the address shows on hover, so people see where the button goes
    expect(screen.getByRole('link', { name: /add to claude/i })).toHaveAttribute('title', 'https://claude.example/refhub');
    const pending = screen.getByRole('button', { name: /add to chatgpt/i });
    expect(pending).toBeDisabled();
    expect(pending.textContent).toMatch(/pending/i);
  });

  it('claude\'s listing is live (approved 2026-12-28); chatgpt\'s is still pending review', async () => {
    const { CHAT_APP_LISTINGS } = await import('@/config/chatAppListings');
    expect(CHAT_APP_LISTINGS.map((l) => l.app)).toEqual(['claude', 'chatgpt']);
    render(<ConnectedAppsCard apps={[]} onDisconnect={vi.fn()} />);
    expect(screen.getByRole('link', { name: /add to claude/i })).toHaveAttribute('href', 'https://claude.ai/directory/connectors/refhub');
    expect(screen.getByRole('button', { name: /add to chatgpt/i })).toBeDisabled();
  });
});
