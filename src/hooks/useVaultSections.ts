import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { VaultSection } from '@/types/database';
import {
  fetchVaultSections,
  createVaultSection,
  updateVaultSection,
  deleteVaultSection,
  reorderVaultSections,
  type VaultSectionInput,
} from '@/lib/vaultSections';
import { showToast } from '@/lib/toast';

export function useVaultSections(vaultId: string | null) {
  const [sections, setSections] = useState<VaultSection[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!vaultId) {
      setSections([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchVaultSections(supabase, vaultId);
      setSections(data);
    } catch (error) {
      showToast({ title: 'Could not load sections', description: (error as Error).message, severity: 'error' });
    } finally {
      setLoading(false);
    }
  }, [vaultId]);

  useEffect(() => {
    load();
  }, [load]);

  const createSection = useCallback(
    async (input: { name: string; description: string | null }): Promise<VaultSection | null> => {
      if (!vaultId) return null;
      try {
        const created = await createVaultSection(supabase, vaultId, { ...input, position: sections.length });
        setSections((prev) => [...prev, created]);
        showToast({ title: 'Section created', source: null });
        return created;
      } catch (error) {
        showToast({ title: 'Could not create section', description: (error as Error).message, severity: 'error' });
        return null;
      }
    },
    [vaultId, sections.length],
  );

  const renameSection = useCallback(
    async (sectionId: string, patch: Partial<VaultSectionInput>): Promise<void> => {
      try {
        const updated = await updateVaultSection(supabase, sectionId, patch);
        setSections((prev) => prev.map((s) => (s.id === sectionId ? updated : s)));
      } catch (error) {
        showToast({ title: 'Could not update section', description: (error as Error).message, severity: 'error' });
      }
    },
    [],
  );

  const deleteSection = useCallback(
    async (sectionId: string): Promise<void> => {
      try {
        await deleteVaultSection(supabase, sectionId);
        setSections((prev) => prev.filter((s) => s.id !== sectionId));
        showToast({ title: 'Section deleted', source: null });
      } catch (error) {
        showToast({ title: 'Could not delete section', description: (error as Error).message, severity: 'error' });
      }
    },
    [],
  );

  const reorderSections = useCallback(
    async (orderedIds: string[]): Promise<void> => {
      if (!vaultId) return;
      const previous = sections;
      const next = orderedIds.map((id, i) => {
        const found = previous.find((s) => s.id === id);
        return found ? { ...found, position: i } : found;
      }).filter((s): s is VaultSection => Boolean(s));
      setSections(next);
      try {
        await reorderVaultSections(supabase, vaultId, next.map((s) => ({ id: s.id, name: s.name })));
      } catch (error) {
        setSections(previous);
        showToast({ title: 'Could not reorder sections', description: (error as Error).message, severity: 'error' });
      }
    },
    [sections, vaultId],
  );

  return { sections, loading, createSection, renameSection, deleteSection, reorderSections, refresh: load };
}
