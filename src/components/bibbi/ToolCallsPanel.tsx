import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { ToolStepLine } from './ToolStepLine';
import type { PaperIndex } from './paperIndex';
import type { ToolStep } from './toolSteps';

/**
 * Every tool call in the chat, attached to the top of the message box (refhub-io/refhub.io#447).
 * Collapsed by default; it opens upwards, and clicking a call jumps to the message that made it.
 */
export function ToolCallsPanel({ steps, papers, onJump }: { steps: ToolStep[]; papers: PaperIndex; onJump: (messageId: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;
  const running = steps.some((s) => s.status === 'running');
  return (
    <div className="mx-2 rounded-t-xl border border-b-0 border-border bg-muted/40">
      {open && (
        <ol aria-label="tool calls" className="max-h-[40vh] space-y-0.5 overflow-y-auto border-b border-border/60 px-2 py-1.5">
          {steps.map((step, i) => (
            <li key={step.callId}>
              <button
                type="button"
                onClick={() => onJump(step.messageId)}
                className="flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="w-5 shrink-0 pt-px text-right font-mono text-[10px] text-muted-foreground/70">{i + 1}</span>
                <ToolStepLine step={step} papers={papers} paperAsText />
              </button>
            </li>
          ))}
        </ol>
      )}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1.5 px-3 py-1 font-mono text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {open ? <ChevronDown className="size-3" /> : <ChevronUp className="size-3" />}
        {`// ${steps.length} tool call${steps.length === 1 ? '' : 's'}`}
        {running && <span className="animate-pulse text-primary">· working</span>}
      </button>
    </div>
  );
}
