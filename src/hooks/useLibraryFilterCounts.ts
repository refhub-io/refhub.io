import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { PublicationFilter } from '@/types/filters';
import { fetchLibraryFilterCounts, type LibraryFilterCounts } from '@/lib/libraryPaging';

/** Long enough that typing a rule's value asks once, when the typing stops. */
const DEBOUNCE_MS = 300;

/**
 * How many of the user's papers match each set of rules (#295): counted on the server, over the
 * whole library: each set's count, and how many any set matches. `null` while counting, or when `filterSets` is null (nothing to count).
 */
export function useLibraryFilterCounts(filterSets: PublicationFilter[][] | null): LibraryFilterCounts | null {
  const key = filterSets ? JSON.stringify(filterSets) : null;
  const [counts, setCounts] = useState<{ key: string; counts: LibraryFilterCounts } | null>(null);

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchLibraryFilterCounts(supabase, JSON.parse(key) as PublicationFilter[][]).then(
        (result) => { if (!cancelled) setCounts({ key, counts: result }); },
        () => { /* the counts are a hint: on failure they stay hidden */ },
      );
    }, DEBOUNCE_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [key]);

  return counts && counts.key === key ? counts.counts : null;
}
