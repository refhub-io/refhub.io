import { useEffect, useRef, useState } from 'react';
import { Loader2 as LoadingIcon, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
const selectClass = 'h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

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

  useEffect(() => {
    let live = true;
    fetchBibbiSettings(accessToken)
      .then(({ settings, reasoningEfforts }) => {
        if (!live) return;
        setCurrent(settings);
        setEfforts(reasoningEfforts);
        if (settings) { setProvider(settings.provider); setModel(settings.model); setEffort(settings.reasoning_effort ?? ''); }
      })
      .catch(() => { /* the panel still works: the API answers again on save */ });
    return () => { live = false; };
  }, [accessToken]);

  const chosen: LlmProvider | '' = provider && keys[provider] ? provider : (available[0] ?? '');
  useEffect(() => {
    if (!chosen) return;
    let live = true;
    setModels([]);
    fetchBibbiModels(accessToken, chosen).then((list) => { if (live) setModels(list); }).catch(() => { if (live) setModels([]); });
    return () => { live = false; };
  }, [accessToken, chosen]);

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
          <select id="bibbi-provider" className={selectClass} value={chosen} onChange={(e) => { setProvider(e.target.value as LlmProvider); setModel(''); setEffort(''); }}>
            {available.map((p) => <option key={p} value={p}>{p === 'custom' ? `custom • ${hostLabel(keys.custom?.baseUrl)}` : p}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="bibbi-model" className="font-mono text-xs">model</Label>
          <Input id="bibbi-model" list="bibbi-models" value={model} onChange={(e) => setModel(e.target.value)} placeholder={models.length ? 'pick or type a model id' : 'type a model id'} className="font-mono text-base sm:text-sm" autoComplete="off" spellCheck={false} />
          <datalist id="bibbi-models">
            {models.map((m) => <option key={m} value={m} />)}
          </datalist>
        </div>
        <div className="space-y-1">
          <Label htmlFor="bibbi-effort" className="font-mono text-xs">reasoning effort</Label>
          <select id="bibbi-effort" className={selectClass} value={effort} onChange={(e) => setEffort(e.target.value)}>
            <option value="">model default</option>
            {(chosen ? efforts[chosen] ?? [] : []).map((level) => <option key={level} value={level}>{level}</option>)}
          </select>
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
