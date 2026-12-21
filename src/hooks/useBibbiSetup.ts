import { useCallback, useEffect, useState } from 'react';
import { fetchBibbiSettings, type BibbiSettings, type LlmProvider } from '@/lib/bibbi';
import { fetchProviderKeys, type ProviderKeyStatus } from '@/lib/providerKeys';

/**
 * Whether bibbi can chat (refhub-io/refhub.io#447): a chosen provider and model, and a saved key
 * for that provider that the provider hasn't rejected.
 */
export function useBibbiSetup(accessToken: string | undefined) {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<BibbiSettings | null>(null);
  const [reasoningEfforts, setReasoningEfforts] = useState<Record<LlmProvider, string[]>>({} as Record<LlmProvider, string[]>);
  const [keys, setKeys] = useState<Record<LlmProvider, ProviderKeyStatus | null>>({ openai: null, mistral: null, deepseek: null, gemini: null, custom: null });
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    if (!accessToken) { setLoading(false); return; }
    setLoading(true);
    try {
      const [providerKeys, bibbi] = await Promise.all([fetchProviderKeys(accessToken), fetchBibbiSettings(accessToken)]);
      setKeys({ openai: providerKeys.keys.openai, mistral: providerKeys.keys.mistral, deepseek: providerKeys.keys.deepseek, gemini: providerKeys.keys.gemini, custom: providerKeys.keys.custom });
      setSettings(bibbi.settings);
      setReasoningEfforts(bibbi.reasoningEfforts);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => { void reload(); }, [reload]);

  const key = settings ? keys[settings.provider] : null;
  const rejected = Boolean(key && key.status === 'failing' && key.lastError === 'rejected');
  return {
    loading,
    failed,
    settings,
    reasoningEfforts,
    keys,
    ready: Boolean(settings && key && !rejected),
    rejectedProvider: rejected && settings ? settings.provider : null,
    reload,
  };
}
