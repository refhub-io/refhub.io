import { useEffect, useRef, useState } from 'react';
import { Loader2 as LoadingIcon, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ModelInput } from './ModelInput';
import { showSuccess } from '@/lib/toast';
import {
  BibbiRequestError,
  fetchBibbiModels,
  fetchBibbiSettings,
  saveBibbiSettings,
  LLM_PROVIDERS,
  type BibbiSettings,
  type LlmProvider,
} from '@/lib/bibbi';
import type { ProviderKeyStatus } from '@/lib/providerKeys';

const hostLabel = (url: string | null | undefined) => { try { return url ? new URL(url).host : 'endpoint'; } catch { return 'endpoint'; } };

/**
 * Which provider, model and reasoning effort bibbi uses (refhub-io/refhub.io#447). Only providers
 * with a saved key are offered; the model list comes from the provider itself, with free text for
 * anything it doesn't list. A chosen effort is checked by the API before it's saved.
 */
export function BibbiModelPicker({ accessToken, keys }: {
  accessToken: string;
  keys: Record<LlmProvider, ProviderKeyStatus | null>;
}) {
  const available = LLM_PROVIDERS.filter((p) => keys[p]);
  const [current, setCurrent] = useState<BibbiSettings | null>(null);
  const [efforts, setEfforts] = useState<Record<LlmProvider, string[]>>({} as Record<LlmProvider, string[]>);
  const [provider, setProvider] = useState<LlmProvider | ''>('');
  const [model, setModel] = useState('');
  const [effort, setEffort] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const tokenRef = useRef(accessToken);
  tokenRef.current = accessToken;

  useEffect(() => {
    let live = true;
    fetchBibbiSettings(tokenRef.current)
      .then(({ settings, reasoningEfforts }) => {
        if (!live) return;
        setCurrent(settings);
        setEfforts(reasoningEfforts);
        if (settings) { setProvider(settings.provider); setModel(settings.model); setEffort(settings.reasoning_effort ?? ''); }
      })
      .catch(() => { /* the panel still works: the API answers again on save */ });
    return () => { live = false; };
  }, []);

  const chosen: LlmProvider | '' = provider && keys[provider] ? provider : (available[0] ?? '');
  useEffect(() => {
    if (!chosen) return;
    let live = true;
    setModels([]);
    fetchBibbiModels(tokenRef.current, chosen).then((list) => { if (live) setModels(list); }).catch(() => { if (live) setModels([]); });
    return () => { live = false; };
  }, [chosen]);

  if (!available.length) {
    return <p className="font-mono text-xs text-muted-foreground">// save a key above to choose a model</p>;
  }

  const save = async () => {
    if (!chosen || !model.trim()) return;
    setBusy(true);
    setProblem(null);
    try {
      const next = await saveBibbiSettings(accessToken, { provider: chosen, model: model.trim(), reasoning_effort: effort || null });
      setCurrent(next);
      showSuccess('Model saved', 'bibbi uses it from your next message.', { source: feedbackRef });
    } catch (caught) {
      setProblem((caught as BibbiRequestError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-border p-4">
      <p className="font-mono text-sm font-semibold">// model</p>
      {current && (
        <p className="font-mono text-xs text-muted-foreground">
          using {current.provider} • {current.model} • {current.reasoning_effort ?? 'model_default'}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="bibbi-provider" className="font-mono text-xs">provider</Label>
          <Select value={chosen} onValueChange={(value) => { setProvider(value as LlmProvider); setModel(''); setEffort(''); }}>
            <SelectTrigger id="bibbi-provider" className="font-mono"><SelectValue /></SelectTrigger>
            <SelectContent>
              {available.map((p) => <SelectItem key={p} value={p} className="font-mono">{p === 'custom' ? `custom • ${hostLabel(keys.custom?.baseUrl)}` : p}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="bibbi-model" className="font-mono text-xs">model</Label>
          <ModelInput id="bibbi-model" value={model} onChange={setModel} models={models} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bibbi-effort" className="font-mono text-xs">reasoning effort</Label>
          <Select value={effort || 'default'} onValueChange={(value) => setEffort(value === 'default' ? '' : value)}>
            <SelectTrigger id="bibbi-effort" className="font-mono"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="default" className="font-mono">model default</SelectItem>
              {(chosen ? efforts[chosen] ?? [] : []).map((level) => <SelectItem key={level} value={level} className="font-mono">{level}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="font-mono text-xs text-muted-foreground">
        // how hard the model thinks before answering. higher is slower and uses more of your quota. not every model accepts every level — saving checks it.
      </p>
      {problem && <p role="alert" className="font-mono text-xs text-destructive">// {problem}</p>}
      <Button onClick={() => void save()} disabled={busy || !model.trim()} className="font-mono">
        {busy ? <LoadingIcon className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
        {busy ? 'checking...' : 'save_model'}
      </Button>
      <div ref={feedbackRef} />
    </div>
  );
}
