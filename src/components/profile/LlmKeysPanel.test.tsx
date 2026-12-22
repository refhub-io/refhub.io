import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderHook } from '@testing-library/react';

vi.mock('@/lib/toast', () => ({ showError: vi.fn(), showSuccess: vi.fn() }));
vi.mock('@/lib/providerKeys', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/providerKeys')>()),
  fetchProviderKeys: vi.fn(),
  saveProviderKey: vi.fn(),
  deleteProviderKey: vi.fn(),
}));
vi.mock('@/lib/bibbi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/bibbi')>()),
  fetchBibbiSettings: vi.fn(),
  fetchBibbiModels: vi.fn(),
  saveBibbiSettings: vi.fn(),
}));

import { LlmKeysPanel } from './LlmKeysPanel';
import { useBibbiSetup } from '@/hooks/useBibbiSetup';
import { deleteProviderKey, fetchProviderKeys, saveProviderKey, type ProviderKeys } from '@/lib/providerKeys';
import { BibbiRequestError, fetchBibbiModels, fetchBibbiSettings, saveBibbiSettings } from '@/lib/bibbi';

const EFFORTS = { custom: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'], openai: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'], gemini: ['none', 'low', 'medium', 'high'], deepseek: ['none', 'low', 'high', 'max'], mistral: ['none', 'low', 'medium', 'high'] };
const saved = (hint: string | null = '1234', status: 'ok' | 'failing' = 'ok', lastError: string | null = null) => ({ hint, status, lastError, lastUsedAt: null, updatedAt: 't', baseUrl: null as string | null });
const keys = (overrides: Partial<ProviderKeys['keys']> = {}): ProviderKeys => ({
  available: true,
  keys: { semantic_scholar: null, openalex: null, openai: null, mistral: null, deepseek: null, gemini: null, custom: null, ...overrides },
});
const row = (provider: string) => document.querySelector(`[data-provider="${provider}"]`) as HTMLElement;

beforeEach(() => {
  vi.mocked(fetchProviderKeys).mockReset();
  vi.mocked(saveProviderKey).mockReset();
  vi.mocked(fetchBibbiSettings).mockReset().mockResolvedValue({ settings: null, reasoningEfforts: EFFORTS });
  vi.mocked(fetchBibbiModels).mockReset().mockResolvedValue(['model-a', 'model-b']);
  vi.mocked(saveBibbiSettings).mockReset();
});

describe('LlmKeysPanel', () => {
  it('lists only saved keys, and adds one through a provider dropdown with where to get it', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue(keys({ mistral: saved('ab12') }));
    vi.mocked(saveProviderKey).mockResolvedValue(saved('9876'));
    render(<LlmKeysPanel accessToken="jwt" />);
    await waitFor(() => expect(row('mistral')).toBeTruthy());
    expect(row('openai')).toBeNull();
    expect(row('mistral').textContent).toContain('····ab12');
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'add a key for' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['openai', 'mistral', 'deepseek', 'gemini', 'custom endpoint']);
    await user.click(screen.getByRole('option', { name: 'gemini' }));
    expect(screen.getByRole('link', { name: /get a gemini key/ }).getAttribute('href')).toBe('https://aistudio.google.com/app/apikey');
    fireEvent.change(screen.getByLabelText('api key'), { target: { value: 'gm-secret-9876' } });
    fireEvent.click(screen.getByRole('button', { name: /save_key/ }));
    await waitFor(() => expect(row('gemini')).toBeTruthy());
    expect(saveProviderKey).toHaveBeenCalledWith('jwt', 'gemini', 'gm-secret-9876', undefined);
    expect(document.body.textContent).not.toContain('gm-secret');
    expect(document.getElementById('bibbi-keys')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/shared/);
  });

  it('saves the one custom endpoint with its https url and an optional key, and says localhost is out of reach', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue(keys());
    vi.mocked(saveProviderKey).mockResolvedValue({ ...saved(''), hint: null, baseUrl: 'https://openrouter.ai/api/v1' });
    render(<LlmKeysPanel accessToken="jwt" />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('combobox', { name: 'add a key for' }));
    await user.click(screen.getByRole('option', { name: 'custom endpoint' }));
    expect(document.body.textContent).toMatch(/localhost/);
    fireEvent.change(screen.getByLabelText('endpoint url'), { target: { value: 'http://openrouter.ai/api/v1' } });
    expect(screen.getByRole('button', { name: /save_endpoint/ })).toHaveProperty('disabled', true);
    fireEvent.change(screen.getByLabelText('endpoint url'), { target: { value: 'https://openrouter.ai/api/v1' } });
    fireEvent.click(screen.getByRole('button', { name: /save_endpoint/ }));
    await waitFor(() => expect(row('custom')).toBeTruthy());
    expect(saveProviderKey).toHaveBeenCalledWith('jwt', 'custom', '', 'https://openrouter.ai/api/v1');
    expect(row('custom').textContent).toContain('openrouter.ai');
    expect(row('custom').textContent).toContain('no_key');
  });

  it('says when a saved key was rejected, and removes one', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue(keys({ mistral: saved('ab12', 'failing', 'rejected') }));
    vi.mocked(deleteProviderKey).mockResolvedValue(undefined);
    render(<LlmKeysPanel accessToken="jwt" />);
    await waitFor(() => expect(row('mistral').textContent).toContain('key_rejected'));
    fireEvent.click(screen.getByRole('button', { name: /remove mistral/ }));
    await waitFor(() => expect(row('mistral')).toBeNull());
    expect(deleteProviderKey).toHaveBeenCalledWith('jwt', 'mistral');
  });
});

describe('model picker', () => {
  it('offers only providers with a saved key, loads their models, and saves the choice with its effort', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue(keys({ deepseek: saved() }));
    vi.mocked(saveBibbiSettings).mockResolvedValue({ provider: 'deepseek', model: 'model-b', reasoning_effort: 'max' });
    render(<LlmKeysPanel accessToken="jwt" />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('combobox', { name: 'provider' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['deepseek']);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(fetchBibbiModels).toHaveBeenCalledWith('jwt', 'deepseek'));
    await user.click(screen.getByLabelText('model'));
    await user.click(await screen.findByRole('option', { name: 'model-b' }));
    expect((screen.getByLabelText('model') as HTMLInputElement).value).toBe('model-b');
    await user.click(screen.getByRole('combobox', { name: 'reasoning effort' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['model default', 'none', 'low', 'high', 'max']);
    await user.click(screen.getByRole('option', { name: 'max' }));
    fireEvent.click(screen.getByRole('button', { name: /save_model/ }));
    await waitFor(() => expect(saveBibbiSettings).toHaveBeenCalledWith('jwt', { provider: 'deepseek', model: 'model-b', reasoning_effort: 'max' }));
    await waitFor(() => expect(document.body.textContent).toContain('using deepseek • model-b • max'));
  });

  it('shows why the model refused an effort', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue(keys({ openai: saved() }));
    vi.mocked(saveBibbiSettings).mockRejectedValue(new BibbiRequestError(422, 'reasoning_effort_unsupported', "This model doesn't accept that reasoning effort"));
    render(<LlmKeysPanel accessToken="jwt" />);
    const user = userEvent.setup();
    await screen.findByRole('combobox', { name: 'provider' });
    fireEvent.change(screen.getByLabelText('model'), { target: { value: 'model-a' } });
    await user.click(screen.getByRole('combobox', { name: 'reasoning effort' }));
    await user.click(screen.getByRole('option', { name: 'xhigh' }));
    fireEvent.click(screen.getByRole('button', { name: /save_model/ }));
    expect(await screen.findByText(/doesn't accept that reasoning effort/)).toBeTruthy();
  });

  it('asks for a key first when there is none', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue(keys());
    render(<LlmKeysPanel accessToken="jwt" />);
    expect(await screen.findByText(/save a key above to choose a model/)).toBeTruthy();
  });
});

describe('useBibbiSetup', () => {
  it('is ready only with settings and a working key for that provider', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue(keys({ openai: saved() }));
    vi.mocked(fetchBibbiSettings).mockResolvedValue({ settings: { provider: 'openai', model: 'm', reasoning_effort: null }, reasoningEfforts: EFFORTS });
    const ready = renderHook(() => useBibbiSetup('jwt'));
    await waitFor(() => expect(ready.result.current.loading).toBe(false));
    expect(ready.result.current.ready).toBe(true);

    vi.mocked(fetchProviderKeys).mockResolvedValue(keys({ openai: saved('1234', 'failing', 'rejected') }));
    const rejected = renderHook(() => useBibbiSetup('jwt'));
    await waitFor(() => expect(rejected.result.current.loading).toBe(false));
    expect(rejected.result.current.ready).toBe(false);
    expect(rejected.result.current.rejectedProvider).toBe('openai');

    vi.mocked(fetchBibbiSettings).mockResolvedValue({ settings: null, reasoningEfforts: EFFORTS });
    const none = renderHook(() => useBibbiSetup('jwt'));
    await waitFor(() => expect(none.result.current.loading).toBe(false));
    expect(none.result.current.ready).toBe(false);
  });

  it('stays put when the session token refreshes: no loader, no refetch', async () => {
    vi.mocked(fetchProviderKeys).mockReset().mockResolvedValue(keys({ openai: saved() }));
    vi.mocked(fetchBibbiSettings).mockResolvedValue({ settings: { provider: 'openai', model: 'm', reasoning_effort: null }, reasoningEfforts: EFFORTS });
    const hook = renderHook(({ token }) => useBibbiSetup(token), { initialProps: { token: 'tok-1' } });
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    const calls = vi.mocked(fetchProviderKeys).mock.calls.length;
    hook.rerender({ token: 'tok-2' });
    expect(hook.result.current.loading).toBe(false);
    expect(hook.result.current.ready).toBe(true);
    await new Promise((r) => setTimeout(r, 50));
    expect(vi.mocked(fetchProviderKeys).mock.calls.length).toBe(calls);
  });
});
