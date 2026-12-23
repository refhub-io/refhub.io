import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { THINKING_WORDS, wordFor } from './thinkingWords';

const prefersReducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The model's thinking under a bibbi reply (refhub-io/refhub.io#447), when its provider shares it:
 * collapsed by default. While it streams, the row cycles through thinking words; afterwards it
 * settles on one past-tense word for the message, with the seconds when they're known.
 */
export function ThinkingBlock({ reasoning, seedKey, seconds, streaming = false }: {
  reasoning: string;
  seedKey: string;
  seconds?: number;
  streaming?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const calm = prefersReducedMotion();

  useEffect(() => {
    if (!streaming || calm) return;
    const timer = window.setInterval(() => setTick((t) => t + 1), 2500);
    return () => window.clearInterval(timer);
  }, [streaming, calm]);

  if (!reasoning) return null;
  const [present, past] = wordFor(seedKey);
  const label = streaming
    ? `// ${calm ? present : THINKING_WORDS[(THINKING_WORDS.findIndex(([p]) => p === present) + tick) % THINKING_WORDS.length][0]}...`
    : `// ${past}${seconds !== undefined && seconds >= 1 ? ` • ${seconds}s` : ''}`;

  return (
    <div className="mt-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'inline-flex items-center gap-1 rounded-md py-0.5 font-mono text-xs text-muted-foreground hover:text-foreground',
          streaming && !calm && 'animate-pulse',
        )}
      >
        {label}
        <ChevronRight aria-hidden="true" className={cn('size-3 transition-transform', open && 'rotate-90')} />
      </button>
      {open && (
        <div className="mt-1 max-h-80 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
          {reasoning}
        </div>
      )}
    </div>
  );
}

/**
 * bibbi at work before anything arrives: waiting for its first word, or running tools. Many models
 * share no thinking (qwen3-coder sends only its answer), so this keeps the thinking words cycling
 * for every model; a model that does share its thinking gets the ThinkingBlock instead.
 */
export function WorkingRow({ seedKey }: { seedKey: string }) {
  const [tick, setTick] = useState(0);
  const calm = prefersReducedMotion();
  useEffect(() => {
    if (calm) return;
    const timer = window.setInterval(() => setTick((t) => t + 1), 2500);
    return () => window.clearInterval(timer);
  }, [calm]);
  const [present] = wordFor(seedKey);
  const word = calm ? present : THINKING_WORDS[(THINKING_WORDS.findIndex(([p]) => p === present) + tick) % THINKING_WORDS.length][0];
  return (
    <p role="status" aria-label="bibbi is working" className={cn('mt-1 font-mono text-xs text-muted-foreground', !calm && 'animate-pulse')}>
      {`// ${word}...`}
    </p>
  );
}
