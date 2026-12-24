import { cn } from '@/lib/utils';
import { PaperCitation } from './PaperCitation';
import type { PaperIndex } from './paperIndex';
import type { ToolStep } from './toolSteps';

/** One tool call as a // line: what bibbi did, the paper as its pill, and the result or the error. */
export function ToolStepLine({ step, papers, more = 0, paperAsText = false }: {
  step: ToolStep; papers: PaperIndex; more?: number;
  /** Inside another button (the panel's rows): the paper's title as text, not its pill. */
  paperAsText?: boolean;
}) {
  const paper = step.paperId ? papers.get(step.paperId) : undefined;
  return (
    <span className={cn('inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-xs', step.status === 'failed' ? 'text-destructive/80' : 'text-muted-foreground')}>
      <span aria-hidden="true">{step.status === 'failed' ? '✗' : step.status === 'running' ? '…' : step.status === 'not_run' ? '–' : '✓'}</span>
      <span>// {step.verb}{step.paperId || step.detail ? ':' : ''}</span>
      {step.paperId && paper && (paperAsText
        ? <span className="max-w-[20rem] truncate text-foreground/80">{paper.title}</span>
        : <PaperCitation itemId={step.paperId} papers={papers} />)}
      {step.paperId && !paper && <span>a paper</span>}
      {step.detail && <span>{step.detail}</span>}
      {step.error && <span>· {step.error}</span>}
      {step.status === 'running' && <span className="animate-pulse">...</span>}
      {step.status === 'not_run' && <span className="opacity-70">· not run</span>}
      {more > 0 && <span className="opacity-70">· +{more} more</span>}
    </span>
  );
}
