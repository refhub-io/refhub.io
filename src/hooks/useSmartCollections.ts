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
  // The id, not the user object: Supabase hands over a new object of the same id on every token
  // refresh (a backgrounded tab regaining focus does one), and depending on the object reloaded
  // the collections, flashing the page blank, on every tab switch.
  const userId = user?.id;
  const [collections, setCollections] = useState<SmartCollection[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!userId) {
      setCollections([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchSmartCollections(supabase, userId);
      setCollections(data);
    } catch {
      showToast({ title: 'Could not load smart collections', severity: 'error' });
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  const createCollectionFn = useCallback(
    async (input: SmartCollectionInput): Promise<SmartCollection | null> => {
      if (!userId) return null;
      try {
        const created = await createSmartCollection(supabase, userId, input);
        setCollections((prev) => [created, ...prev]);
        showToast({ title: 'Smart collection created ✨' });
        return created;
      } catch {
        showToast({ title: 'Could not create smart collection', severity: 'error' });
        return null;
      }
    },
    [userId],
  );

  const updateCollectionFn = useCallback(
    async (id: string, input: SmartCollectionInput): Promise<SmartCollection | null> => {
      try {
        const updated = await updateSmartCollection(supabase, id, input);
        setCollections((prev) => prev.map((c) => (c.id === id ? updated : c)));
        showToast({ title: 'Smart collection updated ✨' });
        return updated;
      } catch {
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
      } catch {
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
