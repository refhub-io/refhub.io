import { useCallback, useState } from 'react';
import type { LoadingPhase } from '@/components/ui/loading';

/**
 * The phases a page's PhaseLoader shows. Completing a phase starts the next pending one.
 * `setPhases` is there for pages that reset or finish the whole list at once.
 */
export function useLoadingPhases(initial: LoadingPhase[] | (() => LoadingPhase[])) {
  const [phases, setPhases] = useState<LoadingPhase[]>(initial);

  const updatePhase = useCallback((phaseId: string, status: LoadingPhase['status']) => {
    setPhases(prev => {
      const next = prev.map(p => (p.id === phaseId ? { ...p, status } : p));
      if (status === 'complete') {
        const nextPending = next.findIndex(p => p.status === 'pending');
        if (nextPending !== -1) next[nextPending] = { ...next[nextPending], status: 'loading' };
      }
      return next;
    });
  }, []);

  return { phases, setPhases, updatePhase };
}
