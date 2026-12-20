import type { ReactNode } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import type { TagTreeState } from '@/hooks/useTagTree';
import { countDescendants, type HierarchicalTag } from '@/lib/tagHierarchy';
import { cn } from '@/lib/utils';

interface TagTreeProps {
  tree: TagTreeState;
  /** What a tag's row holds, beside the indent and the button that opens it. */
  renderTag: (tag: HierarchicalTag) => ReactNode;
  /** Enter in the search field. */
  onSearchEnter?: () => void;
  placeholder?: string;
  /** For the list of tags: its height, above all. */
  listClassName?: string;
}

/** A tag tree to search and collapse. Only layout: what a row does is up to renderTag. */
export function TagTree({ tree, renderTag, onSearchEnter, placeholder = 'search_tags...', listClassName }: TagTreeProps) {
  return (
    <div className="space-y-2 min-w-0">
      <div className="sticky top-0 z-10">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
        <Input
          value={tree.query}
          onChange={(e) => tree.setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            // Often inside a form, which Enter would submit.
            e.preventDefault();
            onSearchEnter?.();
          }}
          placeholder={placeholder}
          aria-label="search tags"
          autoComplete="off"
          className="h-9 pl-9 font-mono text-sm"
        />
      </div>

      {tree.rows.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground font-mono">
          {tree.isSearching ? '// no matching tags' : '// no tags yet'}
        </p>
      ) : (
        <ul className={cn('space-y-1 min-w-0', listClassName)}>
          {tree.rows.map((tag) => {
            const open = tree.isOpen(tag.id);
            const hidden = open ? 0 : countDescendants(tag);
            return (
              <li key={tag.id} className="flex items-center gap-1 min-w-0" style={{ paddingLeft: `${(tag.parentChain?.length ?? 0) * 16}px` }}>
                {/* A search shows what it found, open or not, so there's nothing to open then. */}
                {tag.children?.length && !tree.isSearching ? (
                  <button
                    type="button"
                    onClick={() => tree.toggle(tag.id)}
                    aria-expanded={open}
                    aria-label={`${open ? 'collapse' : 'expand'} ${tag.name}`}
                    className="flex h-7 shrink-0 items-center rounded text-muted-foreground hover:text-foreground"
                  >
                    <ChevronRight className={cn('w-5 h-4 transition-transform', open && 'rotate-90')} />
                  </button>
                ) : (
                  <span className="w-5 shrink-0" />
                )}
                {renderTag(tag)}
                {/* How many tags a closed one hides. Always there, so that what renderTag puts at the end lines up. */}
                <span className="w-7 shrink-0 text-xs text-muted-foreground font-mono" aria-hidden="true">
                  {hidden > 0 && !tree.isSearching && `+${hidden}`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
