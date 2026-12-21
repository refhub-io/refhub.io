import { useEffect, useRef, useState } from 'react';
import { Loader2 as LoadingIcon, Shield } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { showError } from '@/lib/toast';
import { LLM_PROVIDERS, type LlmProvider } from '@/lib/bibbi';
import { fetchProviderKeys, type ProviderKeys } from '@/lib/providerKeys';
import { ProviderKeyRow, type ProviderKeyCopy } from './ProviderKeysPanel';
import { BibbiModelPicker } from './BibbiModelPicker';

const LLM_COPY: Record<LlmProvider, ProviderKeyCopy> = {
  openai: { kind: 'llm', name: 'openai', uses: 'gpt models', getKeyUrl: 'https://platform.openai.com/api-keys' },
  mistral: { kind: 'llm', name: 'mistral', uses: 'mistral models', getKeyUrl: 'https://console.mistral.ai/api-keys' },
  deepseek: { kind: 'llm', name: 'deepseek', uses: 'deepseek models', getKeyUrl: 'https://platform.deepseek.com/api_keys' },
  gemini: { kind: 'llm', name: 'gemini', uses: 'gemini models, through google ai studio', getKeyUrl: 'https://aistudio.google.com/app/apikey' },
};

/**
 * Language model keys for bibbi, refhub's research assistant (refhub-io/refhub.io#447), and the
 * model it uses. Lives on the profile page at #bibbi-keys, where bibbi's setup guide links.
 */
export function LlmKeysPanel({ accessToken }: { accessToken: string | undefined }) {
  const [data, setData] = useState<ProviderKeys | null>(null);
  const [loading, setLoading] = useState(true);
  const cardRef = useRef<HTMLDivElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!accessToken) { setLoading(false); return; }
    let live = true;
    setLoading(true);
    fetchProviderKeys(accessToken)
      .then((next) => { if (live) setData(next); })
      .catch((error) => showError('Failed to load language model keys', (error as Error).message, { source: feedbackRef }))
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [accessToken]);

  useEffect(() => {
    if (window.location.hash === '#bibbi-keys') cardRef.current?.scrollIntoView?.({ block: 'start' });
  }, [loading]);

  if (!accessToken) return null;
  const llmKeys = data ? Object.fromEntries(LLM_PROVIDERS.map((p) => [p, data.keys[p]])) as Record<LlmProvider, ProviderKeys['keys'][LlmProvider]> : null;

  return (
    <Card id="bibbi-keys" ref={cardRef} className="min-w-0 scroll-mt-6 rounded-xl border-2">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle className="font-mono text-base sm:text-xl">llm_provider_keys</CardTitle>
        <CardDescription className="font-mono text-sm text-muted-foreground">
          bibbi, refhub&apos;s research assistant, runs on your own language model key. it&apos;s checked with the provider, stored encrypted, and only used for your chats.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 px-4 pb-4 sm:px-6 sm:pb-6">
        <div ref={feedbackRef} />
        {loading ? (
          <LoadingIcon className="h-4 w-4 animate-spin text-primary" />
        ) : !data?.available || !llmKeys ? (
          <Alert className="border-border bg-muted/50 text-muted-foreground [&>svg]:text-primary">
            <Shield className="h-4 w-4 text-primary" />
            <AlertTitle className="font-mono text-sm text-foreground">not_available</AlertTitle>
            <AlertDescription className="font-mono text-xs sm:text-sm">this server isn&apos;t set up for your own keys yet.</AlertDescription>
          </Alert>
        ) : (
          <>
            {LLM_PROVIDERS.map((provider) => (
              <ProviderKeyRow
                key={provider}
                provider={provider}
                copy={LLM_COPY[provider]}
                current={llmKeys[provider]}
                accessToken={accessToken}
                onChange={(next) => setData((prev) => (prev ? { ...prev, keys: { ...prev.keys, [provider]: next } } : prev))}
              />
            ))}
            <BibbiModelPicker accessToken={accessToken} keys={llmKeys} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
