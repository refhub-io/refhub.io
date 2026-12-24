import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { BibbiMessage } from '@/lib/bibbi';
import { bibkeyOf, type IndexedPaper, type PaperIndex } from '@/components/bibbi/paperIndex';

const CITATION = /\[\[item:([0-9a-zA-Z-]+)(?:\|[^\]]{1,40})?\]\]/g;
const MAX_LOOKUP = 100;

type Row = { id: string; title: string | null; vault_id: string | null; authors: unknown; year: number | null; journal: string | null; booktitle: string | null; doi: string | null; abstract: string | null; bibtex_key?: string | null };

/**
 * bibbi's citations resolved: what its tool results said about each paper, plus a lookup for any
 * cited paper they don't cover (a result cut short, a paper read in an earlier turn). The lookup
 * goes through the user's own access, so it only finds papers in vaults they can open; an id it
 * can't find stays unknown.
 */
export function useCitedPapers(messages: BibbiMessage[], fromTools: PaperIndex): PaperIndex {
  const [found, setFound] = useState<PaperIndex>(() => new Map());
  const asked = useRef(new Set<string>());
  const missing = useMemo(() => {
    const ids = new Set<string>();
    for (const m of messages) {
      // bibbi's citations, and the papers the user mentioned with @.
      if (m.role !== 'assistant' && m.role !== 'user') continue;
      for (const match of m.content.matchAll(CITATION)) if (!fromTools.has(match[1])) ids.add(match[1]);
    }
    return [...ids].filter((id) => !asked.current.has(id)).slice(0, MAX_LOOKUP);
  }, [messages, fromTools]);
  const key = missing.join(',');

  useEffect(() => {
    if (!key) return;
    // Each id is asked once, and its answer is always kept: a reply arriving while the lookup runs
    // changes the messages and reruns this effect, and cancelling then dropped the answer for good.
    const askedIds = asked.current;
    const ids = key.split(',').filter((id) => !askedIds.has(id));
    if (!ids.length) return;
    for (const id of ids) askedIds.add(id);
    void Promise.resolve(
      supabase.from('readable_vault_publications').select('id, title, vault_id, authors, year, journal, booktitle, doi, abstract, bibtex_key').in('id', ids),
    ).then(({ data }) => {
      if (!data?.length) return;
      setFound((prev) => {
        const next = new Map(prev);
        for (const row of data as Row[]) {
          if (!row.title) continue;
          const authors = Array.isArray(row.authors) ? row.authors.filter((a): a is string => typeof a === 'string') : [];
          const paper: IndexedPaper = {
            title: row.title, vaultId: row.vault_id, authors,
            year: row.year, venue: row.journal || row.booktitle || null, doi: row.doi || null, abstract: row.abstract || null,
            bibkey: bibkeyOf({ title: row.title, authors, year: row.year, bibtex_key: row.bibtex_key ?? null }),
          };
          next.set(row.id, paper);
        }
        return next;
      });
    }, () => { /* unknown ids stay unknown */ });
  }, [key]);

  return useMemo(() => (found.size ? new Map([...found, ...fromTools]) : fromTools), [found, fromTools]);
}
