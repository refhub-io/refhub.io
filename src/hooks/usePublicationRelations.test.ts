import { renderHook, waitFor, act } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { usePublicationRelations } from './usePublicationRelations';

const mockInsert = vi.fn();
const mockSelect = vi.fn();
let relatedPapers: Record<string, unknown>[] = [];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'publication_relations') {
        return {
          select: () => ({ or: () => mockSelect() }),
          insert: (payload: unknown) => mockInsert(payload),
        };
      }
      // Related papers are read through readable_vault_publications (#463): a public vault's
      // visitors can't read vault_publications itself.
      if (table === 'readable_vault_publications') {
        return { select: () => ({ in: () => ({ data: relatedPapers, error: null }) }) };
      }
      throw new Error(`unexpected table ${table}`);
    },
  },
}));

describe('usePublicationRelations addRelation direction', () => {
  beforeEach(() => {
    mockInsert.mockReset();
    mockSelect.mockReset();
    mockSelect.mockResolvedValue({ data: [], error: null });
    mockInsert.mockResolvedValue({ error: null });
    relatedPapers = [];
  });

  it('defaults to outgoing: publication_id is the hook-bound id', async () => {
    const { result } = renderHook(() => usePublicationRelations('current', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.addRelation('other', 'cites');
    });

    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({ publication_id: 'current', related_publication_id: 'other', relation_type: 'cites' }),
    );
  });

  it('direction "incoming" swaps publication_id and related_publication_id', async () => {
    const { result } = renderHook(() => usePublicationRelations('current', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.addRelation('other', 'cites', 'incoming');
    });

    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({ publication_id: 'other', related_publication_id: 'current', relation_type: 'cites' }),
    );
  });
});

describe('usePublicationRelations loading', () => {
  beforeEach(() => {
    mockSelect.mockReset();
    relatedPapers = [];
  });

  it('reads the related papers through readable_vault_publications', async () => {
    mockSelect.mockResolvedValue({ data: [{ id: 'r1', publication_id: 'current', related_publication_id: 'other', relation_type: 'cites' }], error: null });
    relatedPapers = [{ id: 'other', vault_id: 'v1', title: 'The other paper', authors: [], notes: null, reading_state: 'unread', important: false }];
    const { result } = renderHook(() => usePublicationRelations('current', 'user-1'));
    await waitFor(() => expect(result.current.relations).toHaveLength(1));
    expect(result.current.relations[0]).toMatchObject({ id: 'other', title: 'The other paper', relation_type: 'cites', relation_direction: 'outgoing' });
  });
});
