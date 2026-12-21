import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, KeyRound, Loader2 as LoadingIcon, Shield, Trash2 } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { showError, showSuccess } from '@/lib/toast';
import { LLM_PROVIDERS, type LlmProvider } from '@/lib/bibbi';
import { deleteProviderKey, fetchProviderKeys, saveProviderKey, type ProviderKeys, type ProviderKeyStatus } from '@/lib/providerKeys';
import { BibbiModelPicker } from './BibbiModelPicker';

const LLM_LABELS: Record<LlmProvider, { name: string; uses: string; getKeyUrl?: string }> = {
  openai: { name: 'openai', uses: 'gpt models', getKeyUrl: 'https://platform.openai.com/api-keys' },
  mistral: { name: 'mistral', uses: 'mistral models', getKeyUrl: 'https://console.mistral.ai/api-keys' },
  deepseek: { name: 'deepseek', uses: 'deepseek models', getKeyUrl: 'https://platform.deepseek.com/api_keys' },
  gemini: { name: 'gemini', uses: 'gemini models, through google ai studio', getKeyUrl: 'https://aistudio.google.com/app/apikey' },
  custom: { name: 'custom endpoint', uses: 'any openai-compatible api over https: openrouter, together, groq, your own server' },
};

const isHttpsUrl = (value: string) => { try { return new URL(value.trim()).protocol === 'https:'; } catch { return false; } };
const hostOf = (url: string | null | undefined) => { try { return url ? new URL(url).host : ''; } catch { return url ?? ''; } };

function statusBadge(key: ProviderKeyStatus) {
  if (key.status === 'failing') {
    return <Badge variant="destructive" className="font-mono">{key.lastError === 'rate_limited' ? 'key_rate_limited' : 'key_rejected'}</Badge>;
  }
  return <Badge className="font-mono">{key.hint ? 'key_saved' : 'no_key'}</Badge>;
}

function SavedKey({ provider, current, onRemove, busy }: { provider: LlmProvider; current: ProviderKeyStatus; onRemove: () => void; busy: boolean }) {
  return (
    <li data-provider={provider} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-mono text-sm font-semibold">{provider === 'custom' ? `custom • ${hostOf(current.baseUrl)}` : LLM_LABELS[provider].name}</p>
        <p className="font-mono text-xs text-muted-foreground">
          {current.hint ? `····${current.hint}` : 'no_key'}
          {current.status === 'failing' && (current.lastError === 'rate_limited' ? ' · hit its rate limit' : ' · the provider rejected it; replace it')}
        </p>
      </div>
      {statusBadge(current)}
      <Button variant="ghost" size="sm" className="font-mono" onClick={onRemove} disabled={busy} aria-label={`remove ${LLM_LABELS[provider].name}`}>
        <Trash2 className="size-4" />
      </Button>
    </li>
  );
}

/**
 * Language model keys for bibbi, refhub's research assistant (refhub-io/refhub.io#447): the saved
 * ones, one "add a key" row with a provider dropdown (the four presets, or one custom
 * OpenAI-compatible https endpoint), and the model picker. Lives at #bibbi-keys on the api keys tab.
 */
export function LlmKeysPanel({ accessToken }: { accessToken: string | undefined }) {
  const [data, setData] = useState<ProviderKeys | null>(null);
  const [loading, setLoading] = useState(true);
  const [provider, setProvider] = useState<LlmProvider>('openai');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  // Session refreshes change the token; only sign-in/out should reload the keys.
  const tokenRef = useRef(accessToken);
  tokenRef.current = accessToken;
  const hasToken = Boolean(accessToken);
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!tokenRef.current) { setLoading(false); return; }
    let live = true;
    setLoading(true);
    fetchProviderKeys(tokenRef.current)
      .then((next) => { if (live) setData(next); })
      .catch((error) => showError('Failed to load language model keys', (error as Error).message, { source: feedbackRef }))
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [hasToken]);

  useEffect(() => {
    if (window.location.hash === '#bibbi-keys') cardRef.current?.scrollIntoView?.({ block: 'start' });
  }, [loading]);

  if (!accessToken) return null;
  const llmKeys = data ? Object.fromEntries(LLM_PROVIDERS.map((p) => [p, data.keys[p]])) as Record<LlmProvider, ProviderKeyStatus | null> : null;
  const saved = llmKeys ? LLM_PROVIDERS.filter((p) => llmKeys[p]) : [];
  const custom = provider === 'custom';
  const canSave = custom ? isHttpsUrl(baseUrl) : apiKey.trim().length > 0;
  const setKey = (p: LlmProvider, next: ProviderKeyStatus | null) => setData((prev) => (prev ? { ...prev, keys: { ...prev.keys, [p]: next } } : prev));

  const save = async () => {
    if (!canSave) return;
    setBusy('save');
    try {
      const next = await saveProviderKey(accessToken, provider, apiKey.trim(), custom ? baseUrl.trim() : undefined);
      setKey(provider, next);
      setApiKey('');
      setBaseUrl('');
      showSuccess(`${LLM_LABELS[provider].name} saved`, 'bibbi can use it for your chats.', { source: feedbackRef });
    } catch (error) {
      showError(`${LLM_LABELS[provider].name} not saved`, (error as Error).message, { source: feedbackRef });
    } finally {
      setBusy(null);
    }
  };

  const remove = async (p: LlmProvider) => {
    setBusy(p);
    try {
      await deleteProviderKey(accessToken, p);
      setKey(p, null);
      showSuccess(`${LLM_LABELS[p].name} removed`, "bibbi can't use it until you add it again.", { source: feedbackRef });
    } catch (error) {
      showError(`${LLM_LABELS[p].name} not removed`, (error as Error).message, { source: feedbackRef });
    } finally {
      setBusy(null);
    }
  };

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
            {saved.length > 0 && (
              <ul className="space-y-2">
                {saved.map((p) => <SavedKey key={p} provider={p} current={llmKeys[p] as ProviderKeyStatus} busy={busy !== null} onRemove={() => void remove(p)} />)}
              </ul>
            )}

            <div className="space-y-3 rounded-xl border border-dashed border-border p-4">
              <p className="font-mono text-sm font-semibold">// add a key</p>
              <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
                <div className="space-y-1">
                  <Label htmlFor="llm-add-provider" className="font-mono text-xs">add a key for</Label>
                  <Select value={provider} onValueChange={(value) => { setProvider(value as LlmProvider); setApiKey(''); setBaseUrl(''); }}>
                    <SelectTrigger id="llm-add-provider" className="font-mono"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {LLM_PROVIDERS.map((p) => <SelectItem key={p} value={p} className="font-mono">{LLM_LABELS[p].name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  {custom && (
                    <>
                      <Label htmlFor="llm-add-url" className="font-mono text-xs">endpoint url</Label>
                      <Input id="llm-add-url" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }} placeholder="https://openrouter.ai/api/v1" className="font-mono text-base sm:text-sm" autoComplete="off" spellCheck={false} />
                    </>
                  )}
                  <Label htmlFor="llm-add-key" className="font-mono text-xs">{custom ? 'api key (optional)' : 'api key'}</Label>
                  <Input id="llm-add-key" type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }} placeholder={llmKeys[provider] ? 'paste a new key to replace it' : `your ${LLM_LABELS[provider].name} key`} className="font-mono text-base sm:text-sm" autoComplete="off" spellCheck={false} />
                </div>
              </div>
              <p className="font-mono text-xs text-muted-foreground">
                // {LLM_LABELS[provider].uses}
                {custom && '. https only, public addresses only. a model on your own machine (localhost) can\'t be reached: requests come from refhub\'s server. one custom endpoint; saving another replaces it.'}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={() => void save()} disabled={!canSave || busy !== null} className="font-mono">
                  {busy === 'save' ? <LoadingIcon className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
                  {busy === 'save' ? 'checking...' : custom ? 'save_endpoint' : 'save_key'}
                </Button>
                {LLM_LABELS[provider].getKeyUrl && (
                  <a href={LLM_LABELS[provider].getKeyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline">
                    get a {LLM_LABELS[provider].name} key <ArrowUpRight aria-hidden="true" className="size-3" />
                  </a>
                )}
              </div>
            </div>

            <BibbiModelPicker accessToken={accessToken} keys={llmKeys} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
