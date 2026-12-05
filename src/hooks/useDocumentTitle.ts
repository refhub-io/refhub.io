import { useEffect } from 'react';

/** index.html's title, which every page without its own shows. */
export const DEFAULT_DOCUMENT_TITLE = 'refhub.io | // your_research_organized';

/**
 * Sets the browser title while the page is shown, as "<title> | refhub.io" (#319). Leaving the
 * page puts back the default, not whatever came before: a prerendered page's own title arrives in
 * its HTML, and must not stick to the next page.
 */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    if (!title) return;
    document.title = `${title} | refhub.io`;
    return () => {
      document.title = DEFAULT_DOCUMENT_TITLE;
    };
  }, [title]);
}
