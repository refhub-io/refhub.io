import { useEffect, useRef, useState } from 'react';
import { useSessionToken } from '@/hooks/useSessionToken';
import { ArrowUpRight, KeyRound, Loader2 as LoadingIcon, Shield, Trash2 } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { showError, showSuccess } from '@/lib/toast';
import {
  DISCOVERY_PROVIDERS,
  deleteProviderKey,
  fetchProviderKeys,
  saveProviderKey,
  type DiscoveryProvider,
  type KeyProvider,
  type ProviderKeys,
  type ProviderKeyStatus,
} from '@/lib/providerKeys';

const PROVIDER_LABELS: Record<DiscoveryProvider, { name: string; uses: string }> = {
  semantic_scholar: { name: 'semantic_scholar', uses: 'search, lookup, recommendations, references and citations, and similarity when expanding a vault' },
  openalex: { name: 'openalex', uses: 'doi metadata, search and related papers (tried before semantic scholar), and finding papers when expanding a vault' },
};

/** How a key row reads: discovery keys fall back to refhub's shared key; bibbi's LLM keys have none. */
export interface ProviderKeyCopy {
  kind: 'discovery' | 'llm';
  name: string;
  uses: string;
  getKeyUrl?: string;
}

function llmBadge(key: ProviderKeyStatus | null) {
  if (!key) return <Badge variant="secondary" className="font-mono">no_key</Badge>;
  if (key.status === 'failing') {
    return <Badge variant="destructive" className="font-mono">{key.lastError === 'rate_limited' ? 'key_rate_limited' : 'key_rejected'}</Badge>;
  }
  return <Badge className="font-mono">key_saved</Badge>;
}

function statusBadge(key: ProviderKeyStatus | null) {
  if (!key) return <Badge variant="secondary" className="font-mono">using_shared_key</Badge>;
  if (key.status === 'failing') {
    return <Badge variant="destructive" className="font-mono">{key.lastError === 'rate_limited' ? 'your_key_rate_limited' : 'your_key_rejected'}</Badge>;
  }
  return <Badge className="font-mono">using_your_key</Badge>;
}

export function ProviderKeyRow({ provider, current, accessToken, onChange, copy }: {
  provider: KeyProvider;
  current: ProviderKeyStatus | null;
  accessToken: string;
  onChange: (next: ProviderKeyStatus | null) => void;
  copy?: ProviderKeyCopy;
}) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const { kind, name, uses, getKeyUrl } = copy ?? { kind: 'discovery' as const, ...PROVIDER_LABELS[provider as DiscoveryProvider] };
  const llm = kind === 'llm';

  const save = async () => {
    if (!value.trim()) return;
    setBusy('save');
    try {
      onChange(await saveProviderKey(accessToken, provider, value.trim()));
      setValue('');
      showSuccess(`${name} key saved`, llm ? 'bibbi can use it for your chats.' : 'your discovery requests use it from now on.', { source: feedbackRef });
    } catch (error) {
      showError(`${name} key not saved`, (error as Error).message, { source: feedbackRef });
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy('remove');
    try {
      await deleteProviderKey(accessToken, provider);
      onChange(null);
      showSuccess(`${name} key removed`, llm ? "bibbi can't use this provider until you add a key again." : "refhub's shared key is used again.", { source: feedbackRef });
    } catch (error) {
      showError(`${name} key not removed`, (error as Error).message, { source: feedbackRef });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-border p-4" data-provider={provider}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-sm font-semibold">{name}</p>
          <p className="font-mono text-xs text-muted-foreground">// {uses}</p>
          {getKeyUrl && (
            <a href={getKeyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline">
              // get a key <ArrowUpRight aria-hidden="true" className="size-3" />
            </a>
          )}
        </div>
        {llm ? llmBadge(current) : statusBadge(current)}
      </div>
      {current && (
        <p className="font-mono text-xs text-muted-foreground">
          saved key ····{current.hint}
          {current.status === 'failing' && (llm
            ? (current.lastError === 'rate_limited'
              ? ' · it hit its rate limit; bibbi works again once it resets'
              : ' · the provider rejected it; replace it to chat with bibbi')
            : (current.lastError === 'rate_limited'
              ? ' · it hit its own rate limit; refhub\'s shared key covered for it'
              : ' · the provider rejected it; refhub\'s shared key is used until you replace it'))}
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Label htmlFor={`provider-key-${provider}`} className="sr-only">{name} api key</Label>
        <Input
          id={`provider-key-${provider}`}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }}
          placeholder={current ? 'paste a new key to replace it' : `your ${name} api key`}
          className="font-mono text-base sm:text-sm"
        />
        <Button onClick={() => void save()} disabled={!value.trim() || busy !== null} className="font-mono">
          {busy === 'save' ? <LoadingIcon className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
          {busy === 'save' ? 'checking...' : 'save_key'}
        </Button>
        {current && (
          <Button variant="outline" onClick={() => void remove()} disabled={busy !== null} className="font-mono">
            <Trash2 className="mr-2 h-4 w-4" />
            remove
          </Button>
        )}
      </div>
      <div ref={feedbackRef} />
    </div>
  );
}

/**
 * The user's own Semantic Scholar / OpenAlex keys (refhub-io/.netlify#31). Discovery uses them
 * instead of refhub's shared keys, and falls back to the shared ones when they fail.
 */
export function ProviderKeysPanel({ accessToken }: { accessToken: string | undefined }) {
  const [data, setData] = useState<ProviderKeys | null>(null);
  const [loading, setLoading] = useState(true);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const { tokenRef, hasToken } = useSessionToken(accessToken);

  useEffect(() => {
    if (!tokenRef.current) {
      setLoading(false);
      return;
    }
    let current = true;
    setLoading(true);
    fetchProviderKeys(tokenRef.current)
      .then((next) => { if (current) setData(next); })
      .catch((error) => showError('failed to load provider keys', (error as Error).message, { source: feedbackRef }))
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [hasToken, tokenRef]);

  if (!accessToken) return null;

  return (
    <Card className="min-w-0 rounded-xl border-2">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle className="font-mono text-base sm:text-xl">discovery_provider_keys</CardTitle>
        <CardDescription className="font-mono text-sm text-muted-foreground">
          paper search and discovery run on refhub&apos;s shared semantic scholar and openalex keys, whose limits every user shares.
          add your own keys to use your own limits instead; if one stops working, refhub&apos;s shared key covers for it.
        </CardDescription>
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-6 sm:pb-6 space-y-4">
        <div ref={feedbackRef} />
        {loading ? (
          <LoadingIcon className="h-4 w-4 animate-spin text-primary" />
        ) : !data?.available ? (
          <Alert className="border-border bg-muted/50 text-muted-foreground [&>svg]:text-primary">
            <Shield className="h-4 w-4 text-primary" />
            <AlertTitle className="font-mono text-sm text-foreground">not_available</AlertTitle>
            <AlertDescription className="font-mono text-xs sm:text-sm">
              this server isn&apos;t set up for your own provider keys; everyone uses refhub&apos;s shared keys.
            </AlertDescription>
          </Alert>
        ) : (
          <>
            <Alert className="border-border bg-muted/50 text-muted-foreground [&>svg]:text-primary">
              <Shield className="h-4 w-4 text-primary" />
              <AlertTitle className="font-mono text-sm text-foreground">stored_encrypted</AlertTitle>
              <AlertDescription className="font-mono text-xs sm:text-sm">
                each key is checked with the provider, then stored encrypted on the backend. refhub only ever shows its last four characters,
                and uses it for your requests, from this app, the cli and your api keys.
              </AlertDescription>
            </Alert>
            {DISCOVERY_PROVIDERS.map((provider) => (
              <ProviderKeyRow
                key={provider}
                provider={provider}
                current={data.keys[provider]}
                accessToken={accessToken}
                onChange={(next) => setData((prev) => (prev ? { ...prev, keys: { ...prev.keys, [provider]: next } } : prev))}
              />
            ))}
          </>
        )}
      </CardContent>
    </Card>
  );
}
