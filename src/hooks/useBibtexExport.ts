import { useCallback, useState } from 'react';
import type { Publication } from '@/types/database';

/** The BibTeX export dialog: which papers it exports, and whether it is open. */
export function useBibtexExport() {
  const [isOpen, setIsOpen] = useState(false);
  const [publications, setPublications] = useState<Publication[]>([]);

  /** Opens the dialog for these papers; does nothing for none. */
  const openExport = useCallback((pubs: Publication[]) => {
    if (pubs.length === 0) return;
    setPublications(pubs);
    setIsOpen(true);
  }, []);

  return { isOpen, setIsOpen, publications, openExport };
}
