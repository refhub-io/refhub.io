import { useState } from 'react';
import { searchPapersByTopic, formatSemanticScholarErrorMessage, type SSPaper } from '@/lib/semanticScholar';

/** How many matches the manual form offers. */
export const TITLE_SEARCH_LIMIT = 5;

/**
 * Find a paper by its title for the manual form (#308): one search per click (or Enter in the
 * title field), never per keystroke, so typing a title costs the API nothing. Picking a match
 * hands it to the form to fill.
 */
export function useManualTitleSearch(title: string) {
  const [matches, setMatches] = useState<SSPaper[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const search = async () => {
    const query = title.trim();
    if (query.length < 2 || searching) return;
    setSearching(true);
    setError(null);
    try {
      setMatches(await searchPapersByTopic(query, TITLE_SEARCH_LIMIT));
    } catch (e) {
      setMatches(null);
      setError(formatSemanticScholarErrorMessage(e, 'Paper search failed.'));
    } finally {
      setSearching(false);
    }
  };
  const clear = () => { setMatches(null); setError(null); };
  return { matches, searching, error, search, clear };
}

