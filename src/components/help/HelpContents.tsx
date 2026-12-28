import type { HelpSection } from '@/lib/helpSections';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

/** Sections grouped under their h2: [{ section, children: h3s }]. An h3 before any h2 stands alone. */
function grouped(sections: HelpSection[]) {
  const groups: { section: HelpSection; children: HelpSection[] }[] = [];
  for (const s of sections) {
    if (s.level === 3 && groups.length) groups[groups.length - 1].children.push(s);
    else groups.push({ section: s, children: [] });
  }
  return groups;
}

/**
 * A long tab's contents: on desktop a column of its sections, each h2 heading a group with its h3s
 * indented under a guide line; on phones a "jump to" menu. The section being read is marked.
 * Nothing for content without sections.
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
      <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
        <span className="shrink-0" aria-hidden="true">jump to</span>
        <Select value={activeId} onValueChange={onJump}>
          <SelectTrigger aria-label="jump to" className="h-10 min-w-0 flex-1 font-mono text-xs">
            <SelectValue placeholder="…" />
          </SelectTrigger>
          <SelectContent position="popper" className="max-h-[60dvh] w-[var(--radix-select-trigger-width)] font-mono text-xs">
            {sections.map((s) => (
              <SelectItem
                key={s.id}
                value={s.id}
                className={cn('whitespace-normal text-xs leading-snug', s.level === 3 ? 'pl-12 text-muted-foreground' : 'font-semibold')}
              >
                {s.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }
  const link = (s: HelpSection) => (
    <a
      href={`#${s.id}`}
      aria-current={s.id === activeId ? 'location' : undefined}
      onClick={(e) => { e.preventDefault(); onJump(s.id); }}
      title={s.title}
      className={cn(
        'block truncate rounded-md px-2 py-1 transition-colors hover:bg-muted/50 hover:text-foreground',
        s.id === activeId
          ? 'bg-primary/10 text-primary'
          : s.level === 2 ? 'font-semibold text-foreground/90' : 'text-muted-foreground',
      )}
    >
      {s.title}
    </a>
  );
  return (
    <nav aria-label="contents" className="font-mono text-xs">
      <ol className="space-y-3">
        {grouped(sections).map(({ section, children }) => (
          <li key={section.id}>
            {link(section)}
            {children.length > 0 && (
              <ol className="ml-3 mt-1 space-y-0.5 border-l border-border/70 pl-2">
                {children.map((c) => <li key={c.id}>{link(c)}</li>)}
              </ol>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
