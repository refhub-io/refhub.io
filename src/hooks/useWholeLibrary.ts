import { useCallback, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { fetchWholeLibrary, type WholeLibrary } from '@/lib/libraryPaging';
import { handleError } from '@/lib/toast';

/**
 * The user's whole library, for what needs every paper (analytics, finding duplicates): loaded on
 * first use, not with the page, which shows "all papers" a page at a time (#295). After a change
 * to the papers, `invalidate` drops it, and the next use loads it again.
 */
export function useWholeLibrary() {
  const [library, setLibrary] = useState<WholeLibrary | null>(null);
  const loadingRef = useRef<Promise<WholeLibrary | null> | null>(null);

  const ensure = useCallback((): Promise<WholeLibrary | null> => {
    if (loadingRef.current) return loadingRef.current;
    const promise = fetchWholeLibrary(supabase).then((loaded) => {
      // An invalidate while it loaded drops this answer.
      if (loadingRef.current === promise) setLibrary(loaded);
      return loaded;
    }, (err) => {
      loadingRef.current = null;
      handleError(err, 'loading your library');
      return null;
    });
    loadingRef.current = promise;
    return promise;
  }, []);

  const invalidate = useCallback(() => {
    loadingRef.current = null;
    setLibrary(null);
  }, []);

  return { library, ensure, invalidate };
}
