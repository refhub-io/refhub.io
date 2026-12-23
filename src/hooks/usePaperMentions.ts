import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

/** A paper the @ list offers. */
export interface MentionPaper {
  id: string;
  title: string;
  year: number | null;
  vaultId: string;
  vaultName: string;
}

const LIMIT = 8;
const DEBOUNCE_MS = 150;

/** A query as an ilike pattern: % and _ match only themselves. */
const likePattern = (query: string) => `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * The papers an @ query in the bibbi composer matches (refhub-io/refhub.io#447): the chat's vault
 * first, through the vault page's own search (title, authors, venue), then the other vaults bibbi
 * may use, by title, through readable_vault_publications. At most 8. Nothing is asked while no @
 * query is open (query null).
 */
export function usePaperMentions(query: string | null, { scopeVaultId, vaults }: { scopeVaultId: string | null; vaults: { id: string; name: string }[] }) {
  const [results, setResults] = useState<MentionPaper[]>([]);
  const [loading, setLoading] = useState(false);
  const vaultKey = vaults.map((v) => v.id).join(',');

  useEffect(() => {
    if (query === null || vaults.length === 0) {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const names = new Map(vaults.map((v) => [v.id, v.name]));
    const timer = setTimeout(async () => {
      const found: MentionPaper[] = [];
      const toPaper = (row: { id: string; title: string; year?: number | null; vault_id: string }): MentionPaper => ({
        id: row.id, title: row.title, year: row.year ?? null, vaultId: row.vault_id, vaultName: names.get(row.vault_id) ?? '',
      });
      try {
        if (scopeVaultId && names.has(scopeVaultId)) {
          const { data, error } = await supabase.rpc('list_vault_papers', {
            p_vault_id: scopeVaultId, p_filters: [], p_sort: 'title', p_direction: 'asc', p_limit: LIMIT, ...(query.trim() ? { p_query: query.trim() } : {}),
          });
          if (error) throw error;
          const papers = ((data as { papers?: { id: string; title: string; year?: number | null; vault_id: string }[] } | null)?.papers ?? []);
          found.push(...papers.map(toPaper));
        }
        const others = vaults.map((v) => v.id).filter((id) => id !== scopeVaultId);
        if (found.length < LIMIT && others.length > 0) {
          const { data, error } = await supabase
            .from('readable_vault_publications')
            .select('id, title, year, vault_id')
            .in('vault_id', others)
            .ilike('title', likePattern(query.trim()))
            .order('title')
            .limit(LIMIT);
          if (error) throw error;
          found.push(...(data ?? []).map((row) => toPaper(row as { id: string; title: string; year: number | null; vault_id: string })));
        }
      } catch {
        // A failed lookup shows as no matches; the user can keep typing.
      }
      if (!cancelled) {
        setResults(found.slice(0, LIMIT));
        setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => { cancelled = true; clearTimeout(timer); };
    // vaultKey stands for vaults: a new array with the same vaults doesn't ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, scopeVaultId, vaultKey]);

  return { results, loading };
}
