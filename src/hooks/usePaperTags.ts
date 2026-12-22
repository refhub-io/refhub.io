import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Tag } from '@/types/database';

/**
 * A vault paper's tags with their colours, loaded once `enabled` (when bibbi's paper card opens).
 * null until loaded; goes through the user's own access, so only tags they can see.
 */
export function usePaperTags(vaultPublicationId: string, enabled: boolean): Tag[] | null {
  const [tags, setTags] = useState<Tag[] | null>(null);
  const loaded = tags !== null;
  useEffect(() => {
    if (!enabled || loaded) return;
    let current = true;
    void Promise.resolve(supabase.from('publication_tags').select('tags(*)').eq('vault_publication_id', vaultPublicationId))
      .then(({ data }) => {
        if (!current) return;
        setTags(((data ?? []) as { tags: Tag | null }[]).flatMap((row) => (row.tags ? [row.tags] : [])));
      }, () => { if (current) setTags([]); });
    return () => { current = false; };
  }, [enabled, loaded, vaultPublicationId]);
  return tags;
}
