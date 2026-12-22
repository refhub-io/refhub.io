import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Publication } from '@/types/database';

/**
 * Opens the paper named by `?paper=<id>` on the vault page (bibbi's "open paper" link opens a new
 * tab here). Waits until the vault is ready, looks in the whole vault if the paper isn't on the
 * loaded page, then drops the parameter so closing the paper doesn't open it again.
 */
export function usePaperFromUrl({ ready, publications, ensureWholeVault, open }: {
  ready: boolean;
  publications: Publication[];
  ensureWholeVault: () => Promise<{ publications: Publication[] } | null>;
  open: (paper: Publication) => void;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const wanted = searchParams.get('paper');
  const handled = useRef<string | null>(null);
  // Read the latest without re-running the lookup when the page's list or callbacks change.
  const latest = useRef({ publications, ensureWholeVault, open });
  latest.current = { publications, ensureWholeVault, open };

  useEffect(() => {
    if (!wanted || !ready || handled.current === wanted) return;
    handled.current = wanted;
    let current = true;
    let finished = false;
    void (async () => {
      const { publications: loaded, ensureWholeVault: loadWhole, open: show } = latest.current;
      let paper = loaded.find((p) => p.id === wanted);
      if (!paper) paper = (await loadWhole().catch(() => null))?.publications.find((p) => p.id === wanted);
      if (!current) return;
      finished = true;
      if (paper) show(paper);
      setSearchParams((prev) => { const next = new URLSearchParams(prev); next.delete('paper'); return next; }, { replace: true });
    })();
    // Cut short (another vault, StrictMode's second run): let the next run try again.
    return () => { current = false; if (!finished) handled.current = null; };
  }, [wanted, ready, setSearchParams]);
}
