import { Fragment } from 'react';

/**
 * A guide caption's inline marks, **bold** and `code`, as elements. Everything else is text: the
 * captions never go through innerHTML.
 */
export function InlineMarks({ text }: { text: string }) {
  const parts = text.split(/(\*\*(?:(?!\*\*)[^])+?\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
          return <strong key={i} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>;
        }
        if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
          return <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em] text-foreground">{part.slice(1, -1)}</code>;
        }
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </>
  );
}
