import type { TagSuggestion, TagSuggestionReason } from '@/lib/tagSuggestions';
import type { Tag } from '@/types/database';
import { HierarchicalTagBadge } from './HierarchicalTagBadge';

const papers = (count: number, kind: string) => `on ${count} ${kind} paper${count === 1 ? '' : 's'}`;

function reasonText(reason: TagSuggestionReason): string {
  switch (reason.kind) {
    case 'named': return 'named in the text';
    case 'linked': return papers(reason.count, 'linked');
    case 'similar': return papers(reason.count, 'similar');
  }
}

interface TagSuggestionsProps {
  suggestions: TagSuggestion[];
  tags: Tag[];
  onPick: (tagId: string) => void;
}

/** Suggested tags, each with why it's there. A click adds it. */
export function TagSuggestions({ suggestions, tags, onPick }: TagSuggestionsProps) {
  if (suggestions.length === 0) return null;
  return (
    <div role="group" aria-label="suggested tags" className="space-y-2 min-w-0">
      <p className="text-xs text-muted-foreground font-mono">// suggested</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 min-w-0">
        {suggestions.map(({ tagId, reason }) => {
          const tag = tags.find(({ id }) => id === tagId);
          return tag && (
            <li key={tagId} className="flex items-center gap-1.5 min-w-0">
              <HierarchicalTagBadge tag={tag} allTags={tags} onClick={() => onPick(tagId)} />
              <span className="text-xs text-muted-foreground">{reasonText(reason)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
