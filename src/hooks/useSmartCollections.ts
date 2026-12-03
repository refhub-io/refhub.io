import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import type { SmartCollection } from '@/types/database';
import {
  fetchSmartCollections,
  createSmartCollection,
  updateSmartCollection,
  deleteSmartCollection,
  type SmartCollectionInput,
} from '@/lib/smartCollections';
import { showToast } from '@/lib/toast';

export function useSmartCollections() {
  const { user } = useAuth();
  const [collections, setCollections] = useState<SmartCollection[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) {
      setCollections([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchSmartCollections(supabase, user.id);
      setCollections(data);
    } catch (error) {
      showToast({ title: 'Could not load smart collections', severity: 'error' });
    } finally {
      setLoading(false);
    }
    // Depend on user.id, not the user object itself: Supabase's
    // onAuthStateChange fires (with a new `user` object of the same id) on
    // every token refresh, which happens automatically when a backgrounded
    // tab regains focus. Depending on the object reference re-triggered a
    // full reload — flashing this page's content to blank on every tab
    // switch, not just an actual login change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const createCollectionFn = useCallback(
    async (input: SmartCollectionInput): Promise<SmartCollection | null> => {
      if (!user) return null;
      try {
        const created = await createSmartCollection(supabase, user.id, input);
        setCollections((prev) => [created, ...prev]);
        showToast({ title: 'Smart collection created ✨' });
        return created;
      } catch (error) {
        showToast({ title: 'Could not create smart collection', severity: 'error' });
        return null;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id],
  );

  const updateCollectionFn = useCallback(
    async (id: string, input: SmartCollectionInput): Promise<SmartCollection | null> => {
      try {
        const updated = await updateSmartCollection(supabase, id, input);
        setCollections((prev) => prev.map((c) => (c.id === id ? updated : c)));
        showToast({ title: 'Smart collection updated ✨' });
        return updated;
      } catch (error) {
        showToast({ title: 'Could not update smart collection', severity: 'error' });
        return null;
      }
    },
    [],
  );

  const deleteCollectionFn = useCallback(
    async (id: string): Promise<boolean> => {
      const previous = collections;
      setCollections((prev) => prev.filter((c) => c.id !== id));
      try {
        await deleteSmartCollection(supabase, id);
        return true;
      } catch (error) {
        setCollections(previous);
        showToast({ title: 'Could not delete smart collection', severity: 'error' });
        return false;
      }
    },
    [collections],
  );

  return {
    collections,
    loading,
    createCollection: createCollectionFn,
    updateCollection: updateCollectionFn,
    deleteCollection: deleteCollectionFn,
  };
}
