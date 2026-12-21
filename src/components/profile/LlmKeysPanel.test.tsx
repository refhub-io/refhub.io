import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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
import { fetchProviderKeys, saveProviderKey, type ProviderKeys } from '@/lib/providerKeys';
import { BibbiRequestError, fetchBibbiModels, fetchBibbiSettings, saveBibbiSettings } from '@/lib/bibbi';

const EFFORTS = { openai: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'], gemini: ['none', 'low', 'medium', 'high'], deepseek: ['none', 'low', 'high', 'max'], mistral: ['none', 'low', 'medium', 'high'] };
const saved = (hint = '1234', status: 'ok' | 'failing' = 'ok', lastError: string | null = null) => ({ hint, status, lastError, lastUsedAt: null, updatedAt: 't' });
const keys = (overrides: Partial<ProviderKeys['keys']> = {}): ProviderKeys => ({
  available: true,
  keys: { semantic_scholar: null, openalex: null, openai: null, mistral: null, deepseek: null, gemini: null, ...overrides },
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
  it('shows the four llm providers, each with where to get a key, and never talks of a shared key', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue(keys());
    render(<LlmKeysPanel accessToken="jwt" />);
    await waitFor(() => expect(row('gemini')).toBeTruthy());
    for (const provider of ['openai', 'mistral', 'deepseek', 'gemini']) expect(row(provider).textContent).toContain('no_key');
    const links = screen.getAllByRole('link', { name: /get a key/ }).map((a) => a.getAttribute('href'));
    expect(links).toEqual([
      'https://platform.openai.com/api-keys',
      'https://console.mistral.ai/api-keys',
      'https://platform.deepseek.com/api_keys',
      'https://aistudio.google.com/app/apikey',
    ]);
    expect(document.getElementById('bibbi-keys')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/shared/);
  });

  it('saves an llm key through the provider key routes', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue(keys());
    vi.mocked(saveProviderKey).mockResolvedValue(saved('9876'));
    render(<LlmKeysPanel accessToken="jwt" />);
    const input = await screen.findByLabelText('openai api key');
    fireEvent.change(input, { target: { value: 'sk-secret-9876' } });
    fireEvent.click(row('openai').querySelector('button')!);
    await waitFor(() => expect(row('openai').textContent).toContain('key_saved'));
    expect(saveProviderKey).toHaveBeenCalledWith('jwt', 'openai', 'sk-secret-9876');
    expect(document.body.textContent).not.toContain('sk-secret');
  });

  it('says when a saved key was rejected', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue(keys({ mistral: saved('ab12', 'failing', 'rejected') }));
    render(<LlmKeysPanel accessToken="jwt" />);
    await waitFor(() => expect(row('mistral').textContent).toContain('key_rejected'));
  });
});

describe('model picker', () => {
  it('offers only providers with a saved key, loads their models, and saves the choice with its effort', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue(keys({ deepseek: saved() }));
    vi.mocked(saveBibbiSettings).mockResolvedValue({ provider: 'deepseek', model: 'model-b', reasoning_effort: 'max' });
    render(<LlmKeysPanel accessToken="jwt" />);
    const provider = await screen.findByLabelText('provider') as HTMLSelectElement;
    expect([...provider.options].map((o) => o.value)).toEqual(['deepseek']);
    await waitFor(() => expect(fetchBibbiModels).toHaveBeenCalledWith('jwt', 'deepseek'));
    fireEvent.change(screen.getByLabelText('model'), { target: { value: 'model-b' } });
    const effort = screen.getByLabelText('reasoning effort') as HTMLSelectElement;
    expect([...effort.options].map((o) => o.value)).toEqual(['', 'none', 'low', 'high', 'max']);
    fireEvent.change(effort, { target: { value: 'max' } });
    fireEvent.click(screen.getByRole('button', { name: /save_model/ }));
    await waitFor(() => expect(saveBibbiSettings).toHaveBeenCalledWith('jwt', { provider: 'deepseek', model: 'model-b', reasoning_effort: 'max' }));
    await waitFor(() => expect(document.body.textContent).toContain('using deepseek • model-b • max'));
  });

  it('shows why the model refused an effort', async () => {
    vi.mocked(fetchProviderKeys).mockResolvedValue(keys({ openai: saved() }));
    vi.mocked(saveBibbiSettings).mockRejectedValue(new BibbiRequestError(422, 'reasoning_effort_unsupported', "This model doesn't accept that reasoning effort"));
    render(<LlmKeysPanel accessToken="jwt" />);
    await screen.findByLabelText('provider');
    fireEvent.change(screen.getByLabelText('model'), { target: { value: 'model-a' } });
    fireEvent.change(screen.getByLabelText('reasoning effort'), { target: { value: 'xhigh' } });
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
});
