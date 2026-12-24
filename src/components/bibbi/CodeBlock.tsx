import { useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { CopyButton } from './CopyButton';

/**
 * A fenced code block in bibbi's answer: the language as a // heading, the highlighted code, and a
 * copy button. Copy reads the text as shown (so a swapped-in bibkey is what gets copied).
 */
/** Text more than code: its long lines wrap instead of scrolling sideways. */
const WRAPS = new Set(['latex', 'tex', 'bibtex', 'text', 'txt', 'markdown', 'md']);

export function CodeBlock({ language, children }: { language: string | null; children: ReactNode }) {
  const preRef = useRef<HTMLPreElement>(null);
  const wraps = !language || WRAPS.has(language);
  return (
    <div className="not-prose my-2 overflow-hidden rounded-lg border border-border bg-muted">
      <div className="flex items-center justify-between border-b border-border/60 px-3 py-1">
        <span className="font-mono text-[11px] text-muted-foreground">{language ? `// ${language}` : ''}</span>
        <CopyButton label="copy code" getText={() => (preRef.current?.textContent ?? '').replace(/\n$/, '')} />
      </div>
      <pre ref={preRef} className={cn('p-3 font-mono text-xs leading-relaxed text-foreground', wraps ? 'whitespace-pre-wrap break-words' : 'overflow-x-auto')}>{children}</pre>
    </div>
  );
}
