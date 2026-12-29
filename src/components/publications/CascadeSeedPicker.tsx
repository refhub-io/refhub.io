import { Checkbox } from '@/components/ui/checkbox';

/**
 * Which papers a round expands from, at most `max`. At the cap the other boxes switch off and a
 * line says why (provider limits).
 */
export function CascadeSeedPicker({ papers, selected, max, onChange }: {
  papers: { id: string; title: string | null }[];
  selected: string[];
  max: number;
  onChange: (next: string[]) => void;
}) {
  const atCap = selected.length >= max;
  return (
    <div className="space-y-2 rounded-xl border-2 border-border/60 p-3">
      {atCap && <p className="font-mono text-xs text-muted-foreground">{`// max ${max} per round (provider limits). expand again from your picks for more.`}</p>}
      <ul className="max-h-56 space-y-1 overflow-y-auto pr-2 [scrollbar-gutter:stable]">
        {papers.map((p) => {
          const checked = selected.includes(p.id);
          return (
            <li key={p.id}>
              <label className="flex items-center gap-2 text-xs">
                <Checkbox
                  checked={checked}
                  disabled={!checked && atCap}
                  onCheckedChange={(on) => onChange(on ? [...selected, p.id].slice(0, max) : selected.filter((id) => id !== p.id))}
                />
                <span className="truncate">{p.title ?? 'untitled'}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
