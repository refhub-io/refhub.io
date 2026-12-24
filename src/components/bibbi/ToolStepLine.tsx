import { cn } from '@/lib/utils';
import { PaperCitation } from './PaperCitation';
import type { PaperIndex } from './paperIndex';
import type { ToolStep } from './toolSteps';

/** One tool call as a // line: what bibbi did, the paper as its pill, and the result or the error. */
export function ToolStepLine({ step, papers, more = 0 }: { step: ToolStep; papers: PaperIndex; more?: number }) {
  return (
    <span className={cn('inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-xs', step.status === 'failed' ? 'text-destructive/80' : 'text-muted-foreground')}>
      <span aria-hidden="true">{step.status === 'failed' ? '✗' : step.status === 'running' ? '…' : '✓'}</span>
      <span>// {step.verb}{step.paperId || step.detail ? ':' : ''}</span>
      {step.paperId && papers.has(step.paperId) && <PaperCitation itemId={step.paperId} papers={papers} />}
      {step.detail && <span>{step.detail}</span>}
      {step.error && <span>· {step.error}</span>}
      {step.status === 'running' && <span className="animate-pulse">...</span>}
      {more > 0 && <span className="opacity-70">· +{more} more</span>}
    </span>
  );
}
