import type { HelpSection } from '@/lib/helpSections';
import { cn } from '@/lib/utils';

/**
 * A long tab's contents: on desktop a column of its sections (h2, with their h3 indented), on phones a
 * "jump to" menu. The section being read is marked. Nothing for content without sections.
 */
export function HelpContents({ sections, activeId, onJump, variant }: {
  sections: HelpSection[];
  activeId?: string;
  onJump: (id: string) => void;
  variant: 'column' | 'menu';
}) {
  if (!sections.some((s) => s.level === 2)) return null;
  if (variant === 'menu') {
    return (
      <label className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
        <span className="shrink-0">jump to</span>
        <select
          aria-label="jump to"
          value={activeId ?? ''}
          onChange={(e) => onJump(e.target.value)}
          className="h-10 min-w-0 flex-1 rounded-lg border border-border/70 bg-background/70 px-2 font-mono text-xs text-foreground"
        >
          {!activeId && <option value="">…</option>}
          {sections.map((s) => (
            <option key={s.id} value={s.id}>{s.level === 3 ? `  ${s.title}` : s.title}</option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <nav aria-label="contents" className="space-y-0.5 font-mono text-xs">
      {sections.map((s) => (
        <a
          key={s.id}
          href={`#${s.id}`}
          aria-current={s.id === activeId ? 'location' : undefined}
          onClick={(e) => { e.preventDefault(); onJump(s.id); }}
          className={cn(
            'block truncate rounded-md px-2 py-1 transition-colors hover:bg-muted/50 hover:text-foreground',
            s.level === 3 && 'pl-5',
            s.id === activeId ? 'bg-primary/10 text-primary' : 'text-muted-foreground',
          )}
        >
          {s.title}
        </a>
      ))}
    </nav>
  );
}
