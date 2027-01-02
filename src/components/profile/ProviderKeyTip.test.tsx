import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const fetchProviderKeys = vi.hoisted(() => vi.fn());
vi.mock('@/lib/providerKeys', async (orig) => ({ ...(await orig<typeof import('@/lib/providerKeys')>()), fetchProviderKeys }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, session: { access_token: 'tok' } }) }));

import { ProviderKeyTip } from './ProviderKeyTip';
import { keyTipDismissed } from '@/lib/keyTip';

const keys = (over: Record<string, unknown> = {}) => ({ available: true, keys: { semantic_scholar: null, openalex: null, openai: null, mistral: null, deepseek: null, gemini: null, custom: null, ...over } });
const renderTip = (props: Partial<Parameters<typeof ProviderKeyTip>[0]> = {}) =>
  render(<MemoryRouter><ProviderKeyTip provider="semantic_scholar" {...props} /></MemoryRouter>);

beforeEach(() => { localStorage.clear(); fetchProviderKeys.mockReset(); });

describe('ProviderKeyTip', () => {
  it('without a key of your own: the tip, linking to your api keys', async () => {
    fetchProviderKeys.mockResolvedValue(keys());
    renderTip();
    const tip = await screen.findByTestId('semantic_scholar-key-tip');
    expect(tip).toHaveTextContent(/your own semantic scholar key/);
    expect(tip).toHaveTextContent(/^\/\/ tip:/);
    expect(screen.getByRole('link', { name: /your own semantic scholar key/ })).toHaveAttribute('href', '/profile-edit?tab=api-keys');
  });

  it('with your own key: nothing', async () => {
    fetchProviderKeys.mockResolvedValue(keys({ semantic_scholar: { hint: 'abcd' } }));
    renderTip();
    await waitFor(() => expect(fetchProviderKeys).toHaveBeenCalled());
    expect(screen.queryByTestId('semantic_scholar-key-tip')).toBeNull();
  });

  it('says the shared limits are busy when they bite', async () => {
    fetchProviderKeys.mockResolvedValue(keys());
    renderTip({ busy: true });
    expect(await screen.findByTestId('semantic_scholar-key-tip')).toHaveTextContent(/the shared provider limits are busy/);
  });

  it("don't show again: remembered per provider, the openalex tip keeps its own", async () => {
    fetchProviderKeys.mockResolvedValue(keys());
    renderTip();
    fireEvent.click(await screen.findByRole('button', { name: /don.t show again/ }));
    expect(screen.queryByTestId('semantic_scholar-key-tip')).toBeNull();
    expect(keyTipDismissed('u1', 'semantic_scholar')).toBe(true);
    expect(keyTipDismissed('u1', 'openalex')).toBe(false);
    // the openalex dismissal keeps the key it always had
    localStorage.setItem('refhub_key_tip_dismissed:u1', '1');
    expect(keyTipDismissed('u1', 'openalex')).toBe(true);
  });
});
