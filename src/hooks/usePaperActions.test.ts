import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { Publication } from '@/types/database';

// Every query records its chain of calls; `respond` decides what it resolves to.
type Query = { table: string; chain: { verb: string; args: unknown[] }[] };
const queries: Query[] = [];
let respond: (q: Query) => { data: unknown; error: unknown } = () => ({ data: null, error: null });
const rpcCalls: { name: string; args: unknown }[] = [];
let rpcError: unknown = null;

const verbs = (q: Query) => q.chain.map((c) => c.verb);
const has = (q: Query, verb: string) => verbs(q).includes(verb);
const arg = (q: Query, verb: string) => q.chain.find((c) => c.verb === verb)?.args;

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const q: Query = { table, chain: [] };
      queries.push(q);
      const builder: Record<string, unknown> = {};
      for (const verb of ['select', 'insert', 'update', 'delete', 'eq', 'in', 'or', 'limit']) {
        builder[verb] = (...args: unknown[]) => { q.chain.push({ verb, args }); return builder; };
      }
      builder.maybeSingle = () => { q.chain.push({ verb: 'maybeSingle', args: [] }); return Promise.resolve(respond(q)); };
      builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(respond(q)).then(resolve, reject);
      return builder;
    },
    rpc: (name: string, args: unknown) => { rpcCalls.push({ name, args }); return Promise.resolve({ data: null, error: rpcError }); },
  },
}));
vi.mock('@/lib/toast', () => ({ showToast: vi.fn() }));

import { usePaperActions, type UsePaperActionsOptions } from './usePaperActions';
import { showToast } from '@/lib/toast';

const toasts = () => vi.mocked(showToast).mock.calls.map((c) => c[0]);
const lastToast = () => toasts().at(-1);
const hook = (over: Partial<UsePaperActionsOptions> = {}) =>
  renderHook(() => usePaperActions({ userId: 'me', publications: [], ...over })).result.current;
const paper = (id: string, title = id) => ({ id, title }) as Publication;

beforeEach(() => {
  queries.length = 0;
  rpcCalls.length = 0;
  rpcError = null;
  respond = () => ({ data: null, error: null });
  vi.mocked(showToast).mockClear();
});

describe('importPapers', () => {
  it('inserts into the library and copies into the vault, returning the new ids', async () => {
    respond = (q) => (q.table === 'publications' && has(q, 'insert') ? { data: [paper('p1'), paper('p2')], error: null } : { data: null, error: null });
    const onInserted = vi.fn();
    await expect(hook().importPapers([{ title: 'a' }, { title: 'b', authors: ['x'] }], 'v1', { onInserted })).resolves.toEqual(['p1', 'p2']);
    expect(arg(queries[0], 'insert')?.[0]).toEqual([
      { title: 'a', user_id: 'me', authors: [] },
      { title: 'b', user_id: 'me', authors: ['x'] },
    ]);
    expect(onInserted).toHaveBeenCalledWith([paper('p1'), paper('p2')]);
    expect(rpcCalls.map((c) => c.args)).toEqual([
      { pub_id: 'p1', target_vault_id: 'v1', user_id: 'me' },
      { pub_id: 'p2', target_vault_id: 'v1', user_id: 'me' },
    ]);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('copies into the page’s vault when no target is chosen', async () => {
    respond = () => ({ data: [paper('p1')], error: null });
    await hook({ vaultId: 'here' }).importPapers([{ title: 'a' }], null);
    expect(rpcCalls[0].args).toMatchObject({ target_vault_id: 'here' });
  });

  it('throws without a toast, so the import dialog keeps the preview', async () => {
    respond = () => ({ data: null, error: { message: 'insert rejected' } });
    await expect(hook().importPapers([{ title: 'a' }])).rejects.toMatchObject({ message: 'insert rejected' });
    rpcError = { message: 'copy failed' };
    respond = () => ({ data: [paper('p1')], error: null });
    await expect(hook().importPapers([{ title: 'a' }], 'v1')).rejects.toMatchObject({ message: 'copy failed' });
    expect(showToast).not.toHaveBeenCalled();
  });

  it('refuses without edit rights', async () => {
    await expect(hook({ canEdit: false }).importPapers([{ title: 'a' }])).rejects.toThrow();
    expect(queries).toHaveLength(0);
  });
});

describe('addToVaults / addPapersToVault', () => {
  // A library paper p1, already in vault "full" and not in vault "empty".
  const library = (q: Query) => {
    if (q.table === 'publications') return { data: { id: 'p1', title: 't', user_id: 'me' }, error: null };
    if (has(q, 'maybeSingle')) return { data: null, error: null };
    if (has(q, 'limit')) return { data: arg(q, 'eq')?.[1] === 'full' ? [{ id: 'c' }] : [], error: null };
    return { data: null, error: null };
  };

  it('copies a library paper into each vault it isn’t in yet', async () => {
    respond = library;
    const onAddedToVaults = vi.fn();
    await hook({ onAddedToVaults }).addToVaults('p1', ['empty', 'full']);
    const inserts = queries.filter((q) => has(q, 'insert'));
    expect(inserts).toHaveLength(1);
    expect(arg(inserts[0], 'insert')?.[0]).toMatchObject({ vault_id: 'empty', original_publication_id: 'p1' });
    expect(lastToast()).toMatchObject({ title: 'Added to 1 vault ✨' });
    expect(onAddedToVaults).toHaveBeenCalledTimes(1);
  });

  it('says so when the paper is already there', async () => {
    respond = library;
    await hook().addToVaults('p1', ['full']);
    expect(queries.some((q) => has(q, 'insert'))).toBe(false);
    expect(lastToast()).toMatchObject({ title: 'Already in that vault', severity: 'warning' });
  });

  it('tracks the library paper a vault copy came from', async () => {
    respond = (q) => (has(q, 'maybeSingle') ? { data: { id: 'copy', original_publication_id: 'p1', title: 't' }, error: null } : { data: [], error: null });
    await hook().addToVaults('copy', ['empty']);
    expect(arg(queries.find((q) => has(q, 'or'))!, 'or')?.[0]).toBe('original_publication_id.eq.p1,id.eq.copy');
    expect(arg(queries.find((q) => has(q, 'insert'))!, 'insert')?.[0]).toMatchObject({ original_publication_id: 'p1' });
  });

  it('copies a vault copy with no library paper as a copy of its own, matched by DOI', async () => {
    const standalone = { id: 'copy', original_publication_id: null, title: 't', doi: '10.1/x' };
    respond = (q) => (has(q, 'maybeSingle') ? { data: standalone, error: null } : { data: [], error: null });
    await hook().addToVaults('copy', ['empty']);
    const check = queries.find((q) => has(q, 'limit'))!;
    expect(has(check, 'or')).toBe(false);
    expect(check.chain.filter((c) => c.verb === 'eq').map((c) => c.args)).toEqual([['vault_id', 'empty'], ['doi', '10.1/x']]);
    expect(arg(queries.find((q) => has(q, 'insert'))!, 'insert')?.[0]).toMatchObject({ vault_id: 'empty', original_publication_id: null });
  });

  it('stops on a failed lookup instead of treating the id as a library paper', async () => {
    respond = (q) => (has(q, 'maybeSingle') && q.table === 'vault_publications' ? { data: null, error: { message: 'lookup failed' } } : library(q));
    await expect(hook().addToVaults('p1', ['empty'])).rejects.toMatchObject({ message: 'lookup failed' });
    expect(queries.some((q) => q.table === 'publications')).toBe(false);
    expect(lastToast()).toMatchObject({ title: 'Error adding paper', severity: 'error' });
  });

  it('gives a drop of several papers one toast and one refresh', async () => {
    respond = (q) => (q.table === 'publications'
      ? { data: { id: arg(q, 'eq')?.[1], title: 't', user_id: 'me' }, error: null }
      : has(q, 'limit') ? { data: String(arg(q, 'or')?.[0]).includes('p3') ? [{ id: 'c' }] : [], error: null } : { data: null, error: null });
    const onAddedToVaults = vi.fn();
    await hook({ onAddedToVaults }).addPapersToVault(['p1', 'p2', 'p3'], 'v1');
    expect(queries.filter((q) => has(q, 'insert'))).toHaveLength(2);
    expect(toasts()).toHaveLength(1);
    expect(lastToast()).toMatchObject({ title: 'Added 2 papers to the vault ✨', description: '1 was already in it.', severity: 'success' });
    expect(onAddedToVaults).toHaveBeenCalledTimes(1);
  });

  // From a page you can only view (#339): the copy is a paper of your own, made by
  // create_vault_publication(), with bibliographic fields only and no tie to the source.
  const viewedCopy = { id: 'copy', original_publication_id: 'their-paper', title: 'Their Paper', doi: '10.1/y', year: 2020, notes: 'their notes', reading_state: 'read' };

  it('from a page you only view, copies the paper as one of your own', async () => {
    respond = (q) => (has(q, 'maybeSingle') ? { data: viewedCopy, error: null } : { data: [], error: null });
    const onAddedToVaults = vi.fn();
    await hook({ canEdit: false, onAddedToVaults }).addToVaults('copy', ['mine']);
    expect(queries.some((q) => has(q, 'insert'))).toBe(false);
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].name).toBe('create_vault_publication');
    const args = rpcCalls[0].args as { p_vault_id: string; p_data: Record<string, unknown>; p_tag_ids: string[] };
    expect(args.p_vault_id).toBe('mine');
    expect(args.p_data).toMatchObject({ title: 'Their Paper', doi: '10.1/y', year: 2020 });
    for (const personal of ['notes', 'reading_state', 'original_publication_id', 'id', 'vault_id']) expect(args.p_data).not.toHaveProperty(personal);
    expect(args.p_tag_ids).toEqual([]);
    expect(lastToast()).toMatchObject({ title: 'Added to 1 vault ✨' });
    expect(onAddedToVaults).toHaveBeenCalledTimes(1);
  });

  it('from a page you only view, matches an existing copy by DOI, or by title without one', async () => {
    respond = (q) => (has(q, 'maybeSingle') ? { data: viewedCopy, error: null } : { data: [{ id: 'there' }], error: null });
    await hook({ canEdit: false }).addToVaults('copy', ['mine']);
    expect(rpcCalls).toHaveLength(0);
    expect(queries.find((q) => has(q, 'limit'))!.chain.filter((c) => c.verb === 'eq').map((c) => c.args)).toEqual([['vault_id', 'mine'], ['doi', '10.1/y']]);
    expect(lastToast()).toMatchObject({ title: 'Already in that vault', severity: 'warning' });

    queries.length = 0;
    respond = (q) => (has(q, 'maybeSingle') ? { data: { ...viewedCopy, doi: null }, error: null } : { data: [], error: null });
    await hook({ canEdit: false }).addToVaults('copy', ['mine']);
    expect(queries.find((q) => has(q, 'limit'))!.chain.filter((c) => c.verb === 'eq').map((c) => c.args)).toEqual([['vault_id', 'mine'], ['title', 'Their Paper']]);
  });

  it('from a page you only view, a dropped paper is copied too', async () => {
    respond = (q) => (has(q, 'maybeSingle') ? { data: viewedCopy, error: null } : { data: [], error: null });
    await hook({ canEdit: false }).addPapersToVault(['copy'], 'mine');
    expect(rpcCalls.map((c) => c.name)).toEqual(['create_vault_publication']);
    expect(lastToast()).toMatchObject({ title: 'Added 1 paper to the vault ✨' });
  });

  it('without a signed-in user, does nothing', async () => {
    renderHook(() => usePaperActions({ userId: null, publications: [] })).result.current.addPapersToVault(['p1'], 'v1');
    expect(queries).toHaveLength(0);
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('deletePapers', () => {
  it('on the library, deletes vault copies and library papers from their own tables', async () => {
    respond = (q) => {
      if (has(q, 'select') && !has(q, 'delete')) return { data: [{ id: 'copy' }], error: null };
      return { data: (arg(q, 'in')?.[1] as string[]).map((id) => ({ id })), error: null };
    };
    const result = await hook().deletePapers([paper('copy'), paper('p1')]);
    expect(result).toEqual({ deleted: ['copy', 'p1'], failed: false });
    const deletes = queries.filter((q) => has(q, 'delete'));
    expect(deletes.map((q) => [q.table, arg(q, 'in')?.[1]])).toEqual([['vault_publications', ['copy']], ['publications', ['p1']]]);
    expect(lastToast()).toMatchObject({ title: '2 papers deleted', source: null });
  });

  it('on a vault page, removes this vault’s copies only and never a library paper', async () => {
    respond = (q) => (has(q, 'delete') ? { data: [{ id: 'copy' }], error: null } : { data: [{ id: 'copy' }], error: null });
    const result = await hook({ vaultId: 'v1' }).deletePapers([paper('copy', 'Attention')]);
    expect(result.deleted).toEqual(['copy']);
    expect(queries.every((q) => q.table === 'vault_publications')).toBe(true);
    expect(queries.every((q) => q.chain.some((c) => c.verb === 'eq' && c.args[0] === 'vault_id' && c.args[1] === 'v1'))).toBe(true);
    expect(lastToast()).toMatchObject({ title: 'Paper removed from vault', description: 'Removed “Attention” from this vault.' });

    respond = () => ({ data: [], error: null });
    queries.length = 0;
    await hook({ vaultId: 'v1' }).deletePapers([paper('elsewhere')]);
    expect(queries.some((q) => has(q, 'delete'))).toBe(false);
  });

  it('reports papers that row-level security kept, instead of a success', async () => {
    respond = (q) => (has(q, 'delete') ? { data: [{ id: 'a' }], error: null } : { data: [{ id: 'a' }, { id: 'b' }], error: null });
    const result = await hook({ vaultId: 'v1' }).deletePapers([paper('a'), paper('b')]);
    expect(result).toEqual({ deleted: ['a'], failed: false });
    expect(lastToast()).toMatchObject({ title: '1 of 2 papers removed', severity: 'error' });

    respond = (q) => (has(q, 'delete') ? { data: [], error: null } : { data: [], error: null });
    await hook().deletePapers([paper('a')]);
    expect(lastToast()).toMatchObject({ title: 'Could not delete paper', severity: 'error', source: null });
  });

  it('stops on a failed lookup and asks the page to reload', async () => {
    respond = () => ({ data: null, error: { message: 'lookup failed' } });
    await expect(hook().deletePapers([paper('a')])).resolves.toEqual({ deleted: [], failed: true });
    expect(queries.some((q) => has(q, 'delete'))).toBe(false);
    expect(lastToast()).toMatchObject({ title: 'Could not delete paper', description: 'lookup failed' });
  });

  it('explains a permission error', async () => {
    respond = (q) => (has(q, 'delete') ? { data: null, error: { code: '42501', message: 'denied' } } : { data: [{ id: 'a' }], error: null });
    await hook({ vaultId: 'v1' }).deletePapers([paper('a')]);
    expect(lastToast()?.description).toMatch(/Ask the vault owner for editor access/);
  });
});
