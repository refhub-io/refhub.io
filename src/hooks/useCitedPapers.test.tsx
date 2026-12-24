import { StrictMode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BibbiMessage } from '@/lib/bibbi';
import type { PaperIndex } from '@/components/bibbi/paperIndex';

const db = vi.hoisted(() => {
  const state = { rows: [] as unknown[], calls: [] as unknown[][], hold: null as null | Promise<void> };
  const query = { select: vi.fn(() => query), in: vi.fn(async (_col: string, ids: string[]) => { state.calls.push(ids); if (state.hold) await state.hold; return { data: state.rows, error: null }; }) };
  return { state, from: vi.fn(() => query), query };
});
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: db.from } }));
const { useCitedPapers } = await import('./useCitedPapers');

const known: PaperIndex = new Map([['p1', { title: 'known', vaultId: 'v1', authors: [], year: null, venue: null, doi: null, abstract: null, bibkey: null }]]);
const answer = (content: string): BibbiMessage => ({ id: content, seq: 1, role: 'assistant', content });

beforeEach(() => { db.state.rows = []; db.state.calls = []; db.state.hold = null; db.from.mockClear(); });

describe('useCitedPapers', () => {
  it('looks up cited papers the tool results don\'t cover, and adds them to the index', async () => {
    db.state.rows = [{ id: 'p2', title: 'Found later', vault_id: 'v2', authors: ['Ada Lovelace'], year: 2020, journal: 'TVCG', booktitle: null, doi: '10.1/x', abstract: 'abs' }];
    const { result } = renderHook(() => useCitedPapers([answer('see [[item:p1]] and [[item:p2|p.3]] and [[item:p3]]')], known));
    await waitFor(() => expect(result.current.get('p2')).toEqual({ title: 'Found later', vaultId: 'v2', authors: ['Ada Lovelace'], year: 2020, venue: 'TVCG', doi: '10.1/x', abstract: 'abs', bibkey: 'lovelace2020found' }));
    expect(db.from).toHaveBeenCalledWith('readable_vault_publications');
    expect(db.state.calls).toEqual([['p2', 'p3']]);
    expect(result.current.get('p1')?.title).toBe('known');
    expect(result.current.has('p3')).toBe(false);
  });

  it('asks nothing when every cited paper is known, and never asks twice for the same ones', async () => {
    const { rerender } = renderHook(({ m }) => useCitedPapers(m, known), { initialProps: { m: [answer('[[item:p1]]')] } });
    expect(db.from).not.toHaveBeenCalled();
    rerender({ m: [answer('[[item:p9]]')] });
    await waitFor(() => expect(db.state.calls).toEqual([['p9']]));
    rerender({ m: [answer('[[item:p9]]'), answer('again [[item:p9]]')] });
    await new Promise((r) => setTimeout(r, 20));
    expect(db.state.calls).toEqual([['p9']]);
  });

  it('still finds the paper under StrictMode, where effects run twice', async () => {
    db.state.rows = [{ id: 'p5', title: 'Strict', vault_id: 'v1', authors: [], year: null, journal: null, booktitle: null, doi: null, abstract: null }];
    const { result } = renderHook(() => useCitedPapers([answer('[[item:p5]]')], known), { wrapper: StrictMode });
    await waitFor(() => expect(result.current.get('p5')?.title).toBe('Strict'));
  });

  it("keeps a lookup's answer when bibbi's reply arrives before it does", async () => {
    let release = () => {};
    db.state.hold = new Promise<void>((resolve) => { release = resolve; });
    db.state.rows = [{ id: 'p9', title: 'Mentioned paper', vault_id: 'v1', authors: [], year: 2022, journal: null, booktitle: null, doi: null, abstract: null }];
    const mine: BibbiMessage = { id: 'u1', seq: 1, role: 'user', content: 'about [[item:p9]]?' };
    const { result, rerender } = renderHook(({ messages }) => useCitedPapers(messages, new Map()), { initialProps: { messages: [mine] } });
    await waitFor(() => expect(db.state.calls.length).toBeGreaterThan(0));
    rerender({ messages: [mine, answer('default answer')] });
    release();
    await waitFor(() => expect(result.current.get('p9')?.title).toBe('Mentioned paper'));
  });
});
