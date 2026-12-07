import { lazy, Suspense } from 'react';
import { cn } from '@/lib/utils';
import { importWithReload } from '@/lib/chunkReload';
import type { MarkdownRendererProps } from '@/components/ui/MarkdownRenderer';

// The renderer brings Markdown, LaTeX and code highlighting: about 240 KB compressed (#236). Paper
// lists showed it in every card's code, though a card renders notes only when they're expanded.
// It loads on first use; until then the text shows as written, so nothing jumps.
const MarkdownRenderer = lazy(importWithReload(() =>
  import('@/components/ui/MarkdownRenderer').then((m) => ({ default: m.MarkdownRenderer }))));

export function LazyMarkdownRenderer(props: MarkdownRendererProps) {
  return (
    <Suspense
      fallback={
        <div className={cn('whitespace-pre-wrap break-words text-sm text-muted-foreground', props.className)}>
          {props.children}
        </div>
      }
    >
      <MarkdownRenderer {...props} />
    </Suspense>
  );
}
