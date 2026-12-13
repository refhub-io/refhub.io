import { describe, it, expect } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { replacePaperTags } from './paperRows';

type Query = { table: string; chain: { verb: string; args: unknown[] }[] };

function client(respond: (q: Query) => { data: unknown; error: unknown }) {
  const queries: Query[] = [];
  const from = (table: string) => {
    const q: Query = { table, chain: [] };
    queries.push(q);
    const builder: Record<string, unknown> = {};
    for (const verb of ['select', 'insert', 'delete', 'eq', 'in']) {
      builder[verb] = (...args: unknown[]) => { q.chain.push({ verb, args }); return builder; };
    }
    builder.maybeSingle = () => Promise.resolve(respond(q));
    builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(respond(q)).then(resolve, reject);
    return builder;
  };
  return { supabase: { from } as unknown as SupabaseClient, queries };
}
const has = (q: Query, verb: string) => q.chain.some((c) => c.verb === verb);
const arg = (q: Query, verb: string) => q.chain.find((c) => c.verb === verb)?.args;

describe('replacePaperTags', () => {
  it('links a vault copy’s tags by vault_publication_id, adding and removing only the difference', async () => {
    const { supabase, queries } = client((q) => (has(q, 'select') ? { data: [{ tag_id: 'a' }, { tag_id: 'b' }], error: null } : { data: null, error: null }));
    await replacePaperTags(supabase, { id: 'copy', vaultCopy: true }, ['b', 'c']);
    expect(arg(queries[0], 'eq')).toEqual(['vault_publication_id', 'copy']);
    const del = queries.find((q) => has(q, 'delete'))!;
    expect(arg(del, 'eq')).toEqual(['vault_publication_id', 'copy']);
    expect(arg(del, 'in')).toEqual(['tag_id', ['a']]);
    expect(arg(queries.find((q) => has(q, 'insert'))!, 'insert')?.[0]).toEqual([{ publication_id: null, vault_publication_id: 'copy', tag_id: 'c' }]);
  });

  it('links a library paper’s tags by publication_id and writes nothing when unchanged', async () => {
    const { supabase, queries } = client(() => ({ data: [{ tag_id: 'a' }], error: null }));
    await replacePaperTags(supabase, { id: 'p', vaultCopy: false }, ['a']);
    expect(arg(queries[0], 'eq')).toEqual(['publication_id', 'p']);
    expect(queries).toHaveLength(1);
  });

  it('throws on a failed write', async () => {
    const { supabase } = client((q) => (has(q, 'insert') ? { data: null, error: { message: 'denied' } } : { data: [], error: null }));
    await expect(replacePaperTags(supabase, { id: 'p', vaultCopy: false }, ['a'])).rejects.toMatchObject({ message: 'denied' });
  });
});
