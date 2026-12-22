import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => {
  const state = { rows: [] as unknown[], asked: [] as string[] };
  const query = { select: vi.fn(() => query), eq: vi.fn((_col: string, id: string) => { state.asked.push(id); return Promise.resolve({ data: state.rows, error: null }); }) };
  return { state, from: vi.fn(() => query), query };
});
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: db.from } }));
const { usePaperTags } = await import('./usePaperTags');

beforeEach(() => { db.state.rows = []; db.state.asked = []; db.from.mockClear(); });

describe('usePaperTags', () => {
  it('loads a paper\'s tags, with their colours, only once asked to', async () => {
    db.state.rows = [{ tags: { id: 't1', name: 'graphs', color: '#7c3aed', parent_id: null } }, { tags: null }];
    const { result, rerender } = renderHook(({ on }) => usePaperTags('p1', on), { initialProps: { on: false } });
    expect(db.from).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
    rerender({ on: true });
    await waitFor(() => expect(result.current).toEqual([{ id: 't1', name: 'graphs', color: '#7c3aed', parent_id: null }]));
    expect(db.from).toHaveBeenCalledWith('publication_tags');
    expect(db.state.asked).toEqual(['p1']);
  });
});
