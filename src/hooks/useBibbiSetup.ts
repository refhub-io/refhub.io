import { useCallback, useEffect, useRef, useState } from 'react';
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
  // The token changes on every session refresh: read the latest, and refetch only on sign-in/out.
  // Only the first load shows a loader; later reloads update quietly.
  const tokenRef = useRef(accessToken);
  tokenRef.current = accessToken;
  const hasToken = Boolean(accessToken);
  const loadedRef = useRef(false);

  const reload = useCallback(async () => {
    const token = tokenRef.current;
    if (!token) { setLoading(false); return; }
    if (!loadedRef.current) setLoading(true);
    try {
      const [providerKeys, bibbi] = await Promise.all([fetchProviderKeys(token), fetchBibbiSettings(token)]);
      setKeys({ openai: providerKeys.keys.openai, mistral: providerKeys.keys.mistral, deepseek: providerKeys.keys.deepseek, gemini: providerKeys.keys.gemini, custom: providerKeys.keys.custom });
      setSettings(bibbi.settings);
      setReasoningEfforts(bibbi.reasoningEfforts);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      loadedRef.current = true;
      setLoading(false);
    }
  }, [hasToken]); // eslint-disable-line react-hooks/exhaustive-deps -- the token is read from tokenRef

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
