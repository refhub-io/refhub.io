import { ArrowUpRight, KeyRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import type { LlmProvider } from '@/lib/bibbi';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';

const PROVIDERS: { id: LlmProvider; what: string; url: string }[] = [
  { id: 'openai', what: 'gpt models; pay as you go', url: 'https://platform.openai.com/api-keys' },
  { id: 'mistral', what: 'mistral models; a free tier to try', url: 'https://console.mistral.ai/api-keys' },
  { id: 'deepseek', what: 'deepseek models; low prices, shows its thinking', url: 'https://platform.deepseek.com/api_keys' },
  { id: 'gemini', what: 'gemini models through google ai studio; a free tier to try', url: 'https://aistudio.google.com/app/apikey' },
];

/**
 * What the chat page shows until bibbi can run (refhub-io/refhub.io#447): bibbi, and how to set it
 * up, step by step. Many people won't know what a language model API key is.
 */
export function BibbiSetupGuide({ rejectedProvider }: { rejectedProvider: LlmProvider | null }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <div className="grid items-center gap-6 sm:grid-cols-[1fr_14rem]">
        <div>
          {rejectedProvider && (
            <p role="alert" className="mb-4 font-mono text-sm text-destructive">// your {rejectedProvider} key was rejected — replace it in key settings</p>
          )}
          <h2 className="font-mono text-lg font-semibold text-primary">// set_up_bibbi</h2>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            bibbi reads your vaults and answers with citations to your own papers. it runs on a language model key of your own: you choose the provider and pay it directly. refhub never pays for or sees your usage.
          </p>
        </div>
        <ProgressiveImage src="/assets/bibbi/laptop.webp" sizes="160px" alt="bibbi the purple octopus typing on a laptop" className="mx-auto block w-40 rounded-[44%_44%_30%_30%] sm:w-full" />
      </div>

      <ol className="mt-8 space-y-6">
        <li>
          <p className="font-mono text-sm font-semibold">1. pick a provider</p>
          <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
            {PROVIDERS.map((p) => <li key={p.id}><span className="font-mono text-foreground">{p.id}</span> — {p.what}</li>)}
            <li><span className="font-mono text-foreground">custom endpoint</span> — any openai-compatible api over https (openrouter, together, groq, your own server). a model on your own computer (localhost) can&apos;t be reached.</li>
          </ul>
        </li>
        <li>
          <p className="font-mono text-sm font-semibold">2. create a key</p>
          <p className="mt-1 text-sm text-muted-foreground">sign in at your provider and create an api key. it usually starts with letters like <code>sk-</code>.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {PROVIDERS.map((p) => (
              <a key={p.id} href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border border-border px-3 py-1.5 font-mono text-xs text-primary hover:bg-muted">
                {p.id} keys <ArrowUpRight aria-hidden="true" className="size-3" />
              </a>
            ))}
          </div>
        </li>
        <li>
          <p className="font-mono text-sm font-semibold">3. paste it into refhub</p>
          <p className="mt-1 text-sm text-muted-foreground">refhub checks it with the provider and stores it encrypted. you only ever see its last four characters.</p>
          <Button asChild className="mt-2 font-mono">
            <Link to="/profile-edit?tab=api-keys#bibbi-keys"><KeyRound className="mr-2 size-4" />open key settings</Link>
          </Button>
        </li>
        <li>
          <p className="font-mono text-sm font-semibold">4. choose a model</p>
          <p className="mt-1 text-sm text-muted-foreground">in the same place: pick a model, and how hard it should think (reasoning effort).</p>
        </li>
        <li>
          <p className="font-mono text-sm font-semibold">5. come back here</p>
          <p className="mt-1 text-sm text-muted-foreground">start a chat about one of your vaults.</p>
        </li>
      </ol>

      <p className="mt-8 font-mono text-xs text-muted-foreground">
        // your chats and the paper details bibbi reads go to the provider you choose, under its terms. chats are deleted after 7 days.
      </p>
      <p className="mt-2 font-mono text-xs text-muted-foreground">
        // bibbi can read your papers&apos; pdfs, a section at a time. that sends more text to the provider, so a question that reads pdfs uses more of your key&apos;s tokens than one that doesn&apos;t.
      </p>
    </div>
  );
}
