import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/lib/toast', () => ({ showError: vi.fn(), showSuccess: vi.fn() }));
vi.mock('@/lib/providerKeys', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/providerKeys')>()),
  fetchProviderKeys: vi.fn(),
  saveProviderKey: vi.fn(),
  deleteProviderKey: vi.fn(),
}));

import { ProviderKeysPanel } from './ProviderKeysPanel';
import { deleteProviderKey, fetchProviderKeys, saveProviderKey, ProviderKeyRequestError } from '@/lib/providerKeys';
import { showError, showSuccess } from '@/lib/toast';

const row = (provider: string) => document.querySelector(`[data-provider="${provider}"]`) as HTMLElement;

beforeEach(() => {
  vi.mocked(fetchProviderKeys).mockReset();
  vi.mocked(saveProviderKey).mockReset();
  vi.mocked(deleteProviderKey).mockReset();
  vi.mocked(showError).mockClear();
  vi.mocked(showSuccess).mockClear();
});

describe('ProviderKeysPanel', () => {
  it('shows each provider on the shared key until one is saved', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue({ available: true, keys: { openai: null, mistral: null, deepseek: null, gemini: null, custom: null, semantic_scholar: null, openalex: null } });
    render(<ProviderKeysPanel accessToken="jwt" />);
    await waitFor(() => expect(row('semantic_scholar')).toBeTruthy());
    expect(row('semantic_scholar').textContent).toContain('using_shared_key');
    expect(row('openalex').textContent).toContain('using_shared_key');
  });

  it('saves a key, clears the field and shows only its last four characters', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue({ available: true, keys: { openai: null, mistral: null, deepseek: null, gemini: null, custom: null, semantic_scholar: null, openalex: null } });
    vi.mocked(saveProviderKey).mockResolvedValue({ hint: '9876', status: 'ok', lastError: null, lastUsedAt: null, updatedAt: 't' });
    render(<ProviderKeysPanel accessToken="jwt" />);
    const input = await screen.findByLabelText('semantic_scholar api key') as HTMLInputElement;
    expect(input.type).toBe('password');

    fireEvent.change(input, { target: { value: '  s2-secret-9876 ' } });
    fireEvent.click(row('semantic_scholar').querySelector('button')!);

    await waitFor(() => expect(row('semantic_scholar').textContent).toContain('using_your_key'));
    expect(saveProviderKey).toHaveBeenCalledWith('jwt', 'semantic_scholar', 's2-secret-9876');
    expect(input.value).toBe('');
    expect(row('semantic_scholar').textContent).toContain('····9876');
    expect(document.body.textContent).not.toContain('s2-secret');
  });

  it('says why a saved key is failing, and that the shared key covers', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue({
      available: true,
      keys: { openai: null, mistral: null, deepseek: null, gemini: null, custom: null, semantic_scholar: null, openalex: { hint: 'ab12', status: 'failing', lastError: 'rejected', lastUsedAt: null, updatedAt: null } },
    });
    render(<ProviderKeysPanel accessToken="jwt" />);
    await waitFor(() => expect(row('openalex').textContent).toContain('your_key_rejected'));
    expect(row('openalex').textContent).toContain("refhub's shared key is used until you replace it");
  });

  it('reports a refused key and keeps what was typed', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue({ available: true, keys: { openai: null, mistral: null, deepseek: null, gemini: null, custom: null, semantic_scholar: null, openalex: null } });
    vi.mocked(saveProviderKey).mockRejectedValue(new ProviderKeyRequestError(422, 'provider_key_rejected', "The provider didn't accept this key"));
    render(<ProviderKeysPanel accessToken="jwt" />);
    const input = await screen.findByLabelText('openalex api key') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'oa-bad-key-1' } });
    fireEvent.click(row('openalex').querySelector('button')!);
    await waitFor(() => expect(showError).toHaveBeenCalledWith('openalex key not saved', "The provider didn't accept this key", expect.anything()));
    expect(input.value).toBe('oa-bad-key-1');
    expect(row('openalex').textContent).toContain('using_shared_key');
  });

  it('removes a key', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue({
      available: true,
      keys: { openai: null, mistral: null, deepseek: null, gemini: null, custom: null, semantic_scholar: { hint: '9876', status: 'ok', lastError: null, lastUsedAt: null, updatedAt: null }, openalex: null },
    });
    vi.mocked(deleteProviderKey).mockResolvedValue();
    render(<ProviderKeysPanel accessToken="jwt" />);
    await waitFor(() => expect(row('semantic_scholar').textContent).toContain('using_your_key'));
    fireEvent.click([...row('semantic_scholar').querySelectorAll('button')].find((b) => b.textContent?.includes('remove'))!);
    await waitFor(() => expect(row('semantic_scholar').textContent).toContain('using_shared_key'));
    expect(deleteProviderKey).toHaveBeenCalledWith('jwt', 'semantic_scholar');
  });

  it('explains when the server has no provider keys set up', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue({ available: false, keys: { openai: null, mistral: null, deepseek: null, gemini: null, custom: null, semantic_scholar: null, openalex: null } });
    render(<ProviderKeysPanel accessToken="jwt" />);
    await waitFor(() => expect(screen.getByText('not_available')).toBeTruthy());
    expect(row('semantic_scholar')).toBeNull();
  });
});
