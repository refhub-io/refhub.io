import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

/**
 * A fenced code block in bibbi's answer: the language as a // heading, the highlighted code, and a
 * copy button. Copy reads the text as shown (so a swapped-in bibkey is what gets copied).
 */
export function CodeBlock({ language, children }: { language: string | null; children: ReactNode }) {
  const preRef = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    const text = (preRef.current?.textContent ?? '').replace(/\n$/, '');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // No clipboard here (permissions, insecure page): leave the button as it is.
    }
  };
  return (
    <div className="not-prose my-2 overflow-hidden rounded-lg border border-border bg-muted">
      <div className="flex items-center justify-between border-b border-border/60 px-3 py-1">
        <span className="font-mono text-[11px] text-muted-foreground">{language ? `// ${language}` : ''}</span>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={copied ? 'copied' : 'copy code'}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {copied ? <Check className="size-3 text-primary" /> : <Copy className="size-3" />}
          {copied ? 'copied' : 'copy'}
        </button>
      </div>
      <pre ref={preRef} className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-foreground">{children}</pre>
    </div>
  );
}
