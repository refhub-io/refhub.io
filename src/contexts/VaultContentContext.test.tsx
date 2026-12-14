import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Profiler, useEffect, type ReactNode } from 'react';

// Per-table results for a fake Supabase client. The vault functions assemble their answers from the
// tables they read, and fail if any of them fails; other tables are plain queries, where every
// builder method chains and the builder resolves to the table's result.
const { results, handleError, signedInUser, auth, requestedTables, pendingTables, rpcCalls, realtime } = vi.hoisted(() => ({
  results: new Map<string, { data: unknown; error: unknown }>(),
  // Tables queried directly, in order; tables that never answer; RPC calls.
  requestedTables: [] as string[],
  pendingTables: new Set<string>(),
  rpcCalls: [] as { fn: string; args: unknown }[],
  // Realtime channels opened (by name), the main channel's status callbacks, its Postgres Changes
  // handlers by table, and the vault topic's broadcast handlers by event.
  realtime: {
    opened: 0,
    removed: 0,
    channels: [] as string[],
    statusCallbacks: [] as ((status: string, err?: unknown) => void)[],
    handlers: {} as Record<string, (payload: unknown) => void>,
    broadcast: {} as Record<string, (message: { payload: unknown }) => void>,
  },
  // One object, like the real auth state between token refreshes. Components read auth.user
  // through a store, so auth.set() re-renders only those that call useAuth, as a token refresh
  // re-renders only the auth state's subscribers in the app.
  signedInUser: { id: 'user-1' },
  auth: {
    user: null as { id: string } | null,
    listeners: new Set<() => void>(),
    set(user: { id: string } | null) { this.user = user; this.listeners.forEach((listener) => listener()); },
    subscribe(listener: () => void) { auth.listeners.add(listener); return () => auth.listeners.delete(listener); },
  },
  handleError: vi.fn((_error: unknown, _context: string, _hasData?: boolean) => 'Could not load vault content'),
}));

vi.mock('@/integrations/supabase/client', () => {
  const resultFor = (table: string) =>
    pendingTables.has(table) ? new Promise<never>(() => {}) : Promise.resolve(results.get(table) ?? { data: [], error: null });
  const query = (table: string) => {
    const builder: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'is', 'in', 'or', 'order', 'range', 'limit']) builder[method] = () => builder;
    builder.single = () => resultFor(table);
    builder.maybeSingle = () => resultFor(table);
    builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      resultFor(table).then(resolve, reject);
    return builder;
  };
  // The tables the vault's functions read (#295): get_vault_meta, list_vault_papers,
  // vault_tag_counts and relations_for_papers answer from these, and fail when one does.
  const contentTables = {
    vault: 'vaults', vault_publications: 'vault_publications', tags: 'tags', vault_shares: 'vault_shares',
    publication_tags: 'publication_tags', publication_relations: 'publication_relations',
    pdf_assets: 'publication_pdf_assets',
  };
  const read = async (...tables: string[]) => {
    const answers = await Promise.all(tables.map(resultFor));
    const failed = answers.find((answer) => answer.error);
    // Each table's rows, read by the fake functions below for their ids, dates and links.
    return failed ? { failed } : { rows: answers.map((answer) => answer.data as Record<string, string>[] | null) };
  };
  const vaultFunction = async (fn: string) => {
    if (fn === 'get_vault_meta') {
      const r = await read('vaults', 'tags', 'vault_shares', 'vault_publications');
      if (r.failed) return { data: null, error: r.failed.error };
      const [vault, tags, shares, papers] = r.rows!;
      const latest = [...(papers ?? [])].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0];
      return { data: { vault, tags, vault_shares: shares, paper_count: (papers ?? []).length, last_update: latest ? { updated_at: latest.updated_at, updated_by: latest.updated_by } : null }, error: null };
    }
    if (fn === 'list_vault_papers') {
      const r = await read('vault_publications', 'publication_tags', 'publication_relations', 'publication_pdf_assets');
      if (r.failed) return { data: null, error: r.failed.error };
      const [papers, links, relations, pdfs] = r.rows!;
      const counts: Record<string, number> = {};
      for (const rel of relations ?? []) for (const end of [rel.publication_id, rel.related_publication_id]) counts[end] = (counts[end] ?? 0) + 1;
      return { data: { papers: papers ?? [], tag_links: links ?? [], relation_counts: counts, pdf_assets: pdfs ?? [], total: (papers ?? []).length, next_cursor: null }, error: null };
    }
    if (fn === 'vault_tag_counts') {
      const r = await read('publication_tags');
      if (r.failed) return { data: null, error: r.failed.error };
      const counts: Record<string, number> = {};
      for (const link of r.rows![0] ?? []) counts[link.tag_id] = (counts[link.tag_id] ?? 0) + 1;
      return { data: counts, error: null };
    }
    if (fn === 'relations_for_papers') {
      const r = await read('publication_relations');
      return r.failed ? { data: null, error: r.failed.error } : { data: r.rows![0] ?? [], error: null };
    }
    throw new Error(`unexpected rpc ${fn}`);
  };
  const channelFor = (name: string) => {
    const channel = {
      on: (type: string, filter: { table?: string; event?: string }, handler: (payload: never) => void) => {
        if (type === 'broadcast') realtime.broadcast[filter.event ?? ''] = handler as (message: { payload: unknown }) => void;
        else realtime.handlers[filter.table ?? ''] = handler as (payload: unknown) => void;
        return channel;
      },
      subscribe: (callback?: (status: string, err?: unknown) => void) => {
        if (callback && name.startsWith('vault-content-sync-')) realtime.statusCallbacks.push(callback);
        return channel;
      },
    };
    return channel;
  };
  return {
    supabase: {
      from: (table: string) => {
        if (Object.values(contentTables).includes(table)) throw new Error(`selected ${table} directly`);
        requestedTables.push(table);
        return query(table);
      },
      rpc: (fn: string, args: unknown) => {
        rpcCalls.push({ fn, args });
        // Chainable like the client's (relations are read with .order().range()).
        const result = vaultFunction(fn);
        const chain: Record<string, unknown> = { then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => result.then(ok, bad) };
        chain.order = () => chain;
        chain.range = () => chain;
        return chain;
      },
      channel: (name: string) => { realtime.opened += 1; realtime.channels.push(name); return channelFor(name); },
      removeChannel: () => { realtime.removed += 1; },
    },
  };
});
vi.mock('@/hooks/useAuth', async () => {
  const { useSyncExternalStore } = await import('react');
  return { useAuth: () => ({ user: useSyncExternalStore(auth.subscribe, () => auth.user) }) };
});
vi.mock('@/lib/toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/toast')>()),
  handleError,
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VaultContentProvider as RealVaultContentProvider, useVaultContent, useVaultContentActions } from './VaultContentContext';
import { getVaultContentSnapshot, hasVaultContentSnapshot, setVaultContentSnapshot } from '@/lib/vaultContentCache';
import type { Publication } from '@/types/database';
import { DEFAULT_VAULT_QUERY } from '@/lib/vaultPaging';

// The provider keeps its snapshots in the query cache: one client across a test's renders, as in
// the app, cleared before each test.
const queryClient = new QueryClient();
function VaultContentProvider({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}><RealVaultContentProvider>{children}</RealVaultContentProvider></QueryClientProvider>;
}
const hasSnapshot = () => hasVaultContentSnapshot(queryClient, 'vault-1', 'user-1');

const paperFromRealtime = { id: 'vp-2', title: 'Added by realtime' } as unknown as Publication;

function OpenVault({ vaultId }: { vaultId: string }) {
  const { publications, error, loading, currentVault, pdfAssetsMap } = useVaultContent();
  const { setCurrentVaultId, addPublication, updateCurrentVault, refreshVaultContent } = useVaultContentActions();
  useEffect(() => {
    setCurrentVaultId(vaultId);
  }, [vaultId, setCurrentVaultId]);
  return (
    <>
      <output data-testid="vault">{JSON.stringify({ papers: publications.length, error })}</output>
      <output data-testid="loading">{String(loading)}</output>
      <output data-testid="pdfs">{JSON.stringify(pdfAssetsMap)}</output>
      <button onClick={() => void refreshVaultContent()}>refresh</button>
      <button onClick={() => addPublication(paperFromRealtime)}>add_paper</button>
      <button onClick={() => currentVault && updateCurrentVault({ ...currentVault, name: 'Renamed' })}>rename</button>
    </>
  );
}

function OpenVaultLinks() {
  const { publicationTags, paging } = useVaultContent();
  return <output data-testid="links">{JSON.stringify({ tags: publicationTags.map((pt) => pt.id), relationCounts: paging.relationCounts })}</output>;
}

const shown = () => JSON.parse(screen.getByTestId('vault').textContent ?? '{}');
const links = () => JSON.parse(screen.getByTestId('links').textContent ?? '{}');
const pdfs = () => JSON.parse(screen.getByTestId('pdfs').textContent ?? '{}');
// How many times the vault itself loaded (one load: meta, first page and tag counts).
const loads = () => rpcCalls.filter((call) => call.fn === 'list_vault_papers' && (call.args as { p_after?: unknown }).p_after == null && (call.args as { p_limit?: number }).p_limit === 100).length;

beforeEach(() => {
  queryClient.clear();
  handleError.mockClear();
  results.clear();
  requestedTables.length = 0;
  pendingTables.clear();
  rpcCalls.length = 0;
  auth.user = signedInUser;
  realtime.opened = 0;
  realtime.removed = 0;
  realtime.channels = [];
  realtime.statusCallbacks.length = 0;
  realtime.handlers = {};
  realtime.broadcast = {};
  results.set('vault_publications', {
    data: [{
      id: 'vp-1', vault_id: 'vault-1', original_publication_id: 'p-1', title: 'A paper', authors: ['Ada Lovelace'],
      created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', updated_by: null,
    }],
    error: null,
  });
  results.set('vaults', { data: { id: 'vault-1', name: 'A vault', user_id: 'user-1' }, error: null });
});

describe('VaultContentContext loading a vault', () => {
  it('shows and caches the vault when it loads', async () => {
    render(<VaultContentProvider><OpenVault vaultId="vault-1" /></VaultContentProvider>);

    await waitFor(() => expect(shown().papers).toBe(1));
    expect(hasSnapshot()).toBe(true);
    expect(handleError).not.toHaveBeenCalled();
  });

  // #253: a failed tag query used to be ignored, so the vault showed, and was cached, untagged.
  // The tag links now come in the same call as everything else, so they fail with it.
  it('reports a failed load as an error and caches nothing, also when only the tag links fail', async () => {
    const tagError = { code: '57014', message: 'canceling statement due to statement timeout' };
    results.set('publication_tags', { data: null, error: tagError });

    render(<VaultContentProvider><OpenVault vaultId="vault-1" /></VaultContentProvider>);

    await waitFor(() => expect(handleError).toHaveBeenCalledWith(tagError, 'loading vault content', false));
    await waitFor(() => expect(shown().error).toBe('Could not load vault content'));
    expect(shown().papers).toBe(0);
    expect(hasSnapshot()).toBe(false);
  });

  // #256: the catch block read the paper list from a stale closure, still empty after the vault
  // loaded, so a failed refresh replaced the loaded vault with an error screen.
  it('keeps a loaded vault on screen when a later refresh fails', async () => {
    render(<VaultContentProvider><OpenVault vaultId="vault-1" /></VaultContentProvider>);
    await waitFor(() => expect(shown().papers).toBe(1));

    const tagError = { code: '57014', message: 'canceling statement due to statement timeout' };
    results.set('publication_tags', { data: null, error: tagError });
    fireEvent.click(screen.getByRole('button', { name: 'refresh' }));

    await waitFor(() => expect(handleError).toHaveBeenCalledWith(tagError, 'loading vault content', true));
    expect(shown()).toEqual({ papers: 1, error: null });
  });

  // #256: renaming the vault wrote the cached arrays back over newer state, so a paper added
  // since the load (by realtime, for example) dropped out of the cache.
  it('caches the current papers, not older cached ones, when the vault is renamed', async () => {
    render(<VaultContentProvider><OpenVault vaultId="vault-1" /></VaultContentProvider>);
    await waitFor(() => expect(shown().papers).toBe(1));

    fireEvent.click(screen.getByRole('button', { name: 'add_paper' }));
    await waitFor(() => expect(shown().papers).toBe(2));
    fireEvent.click(screen.getByRole('button', { name: 'rename' }));

    const cached = getVaultContentSnapshot<{ currentVault: { name: string }; publications: unknown[] }>(queryClient, 'vault-1', 'user-1');
    expect(cached?.currentVault.name).toBe('Renamed');
    expect(cached?.publications).toHaveLength(2);
  });

  // #258: an access check of its own, then two dependent batches of selects, then a third for
  // stored PDFs. The mock throws on a direct select of any of the vault's tables, the access
  // check's included.
  it('loads the vault and its first page together, without selecting its tables or checking access itself', async () => {
    render(<VaultContentProvider><OpenVault vaultId="vault-1" /></VaultContentProvider>);
    await waitFor(() => expect(shown().papers).toBe(1));

    expect(rpcCalls.map((call) => call.fn).sort()).toEqual(['get_vault_meta', 'list_vault_papers', 'vault_tag_counts']);
    expect(rpcCalls.find((call) => call.fn === 'list_vault_papers')?.args).toMatchObject({ p_vault_id: 'vault-1', p_limit: 100, p_sort: 'created', p_direction: 'desc' });
    expect(requestedTables).toEqual([]);
    expect(handleError).not.toHaveBeenCalled();
  });

  // Without an access check to wait for, every new user object started another fetch: the auth
  // state hands one over on each token refresh, and several while a session restores.
  it('loads once while the session restores, and not again on a token refresh', async () => {
    const tree = () => <VaultContentProvider><OpenVault vaultId="vault-1" /></VaultContentProvider>;
    auth.user = null;
    const view = render(tree());
    auth.user = { id: 'user-1' };
    view.rerender(tree());
    await waitFor(() => expect(shown().papers).toBe(1));

    auth.user = { id: 'user-1' };
    view.rerender(tree());
    auth.user = { id: 'user-1' };
    view.rerender(tree());

    expect(loads()).toBe(1);
  });

  // The channel depended on the user object, which the auth state replaces on every token
  // refresh: it was torn down and opened again, and changes in between never arrived.
  it('keeps its realtime channel through a token refresh', async () => {
    const tree = () => <VaultContentProvider><OpenVault vaultId="vault-1" /></VaultContentProvider>;
    const view = render(tree());
    await waitFor(() => expect(shown().papers).toBe(1));
    const opened = realtime.opened;

    auth.user = { id: 'user-1' };
    view.rerender(tree());

    expect(realtime.opened).toBe(opened);
  });

  // Changes made while the channel is down are never delivered.
  it('fetches the vault again when its realtime channel re-joins after a drop', async () => {
    render(<VaultContentProvider><OpenVault vaultId="vault-1" /></VaultContentProvider>);
    await waitFor(() => expect(shown().papers).toBe(1));
    const report = realtime.statusCallbacks.at(-1)!;

    act(() => report('SUBSCRIBED'));
    expect(loads()).toBe(1);

    act(() => { report('CHANNEL_ERROR'); report('SUBSCRIBED'); });
    await waitFor(() => expect(loads()).toBe(2));
  });

  // #259: tag links and relations have no vault column, so the page subscribed to every change to
  // them that the user could see, in any vault. The database sends this vault's to its own topic.
  it("takes tag links and relations from the vault's private topic", async () => {
    render(<VaultContentProvider><OpenVault vaultId="vault-1" /><OpenVaultLinks /></VaultContentProvider>);
    await waitFor(() => expect(shown().papers).toBe(1));

    expect(realtime.channels).toContain('vault:vault-1');
    expect(realtime.handlers.publication_tags).toBeUndefined();
    expect(realtime.handlers.publication_relations).toBeUndefined();

    act(() => {
      realtime.broadcast.INSERT({ payload: { table: 'publication_tags', record: { id: 'pt-new', vault_publication_id: 'vp-1', publication_id: null, tag_id: 'tag-1' }, old_record: null } });
      realtime.broadcast.INSERT({ payload: { table: 'publication_relations', record: { id: 'rel-new', publication_id: 'vp-1', related_publication_id: 'vp-9', relation_type: 'cites' }, old_record: null } });
    });
    await waitFor(() => expect(links()).toEqual({ tags: ['pt-new'], relationCounts: { 'vp-1': 1 } }));

    act(() => {
      realtime.broadcast.DELETE({ payload: { table: 'publication_tags', record: null, old_record: { id: 'pt-new', vault_publication_id: 'vp-1' } } });
    });
    await waitFor(() => expect(links().tags).toEqual([]));
  });

  // Row-level security hides a vault the user can't read: the call answers with no vault.
  it('clears a vault the user can no longer read, without an error, and drops its cache', async () => {
    render(<VaultContentProvider><OpenVault vaultId="vault-1" /></VaultContentProvider>);
    await waitFor(() => expect(shown().papers).toBe(1));
    expect(hasSnapshot()).toBe(true);

    results.set('vaults', { data: null, error: null });
    results.set('vault_publications', { data: [], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'refresh' }));

    await waitFor(() => expect(shown().papers).toBe(0));
    expect(shown().error).toBeNull();
    expect(hasSnapshot()).toBe(false);
    expect(handleError).not.toHaveBeenCalled();
  });

  it('has the stored PDF links with the papers, and restores them from the cache on a revisit', async () => {
    results.set('publication_pdf_assets', {
      data: [{ publication_id: 'p-1', vault_publication_id: null, stored_pdf_url: 'https://drive.example/a' }],
      error: null,
    });
    const first = render(<VaultContentProvider><OpenVault vaultId="vault-1" /></VaultContentProvider>);
    await waitFor(() => expect(shown().papers).toBe(1));
    expect(pdfs()).toEqual({ 'vp-1': 'https://drive.example/a' });
    first.unmount();

    // Back again while the refresh is still on its way: the cached links show at once.
    pendingTables.add('vaults');
    render(<VaultContentProvider><OpenVault vaultId="vault-1" /></VaultContentProvider>);
    await waitFor(() => expect(shown().papers).toBe(1));
    expect(pdfs()).toEqual({ 'vp-1': 'https://drive.example/a' });
  });

  it("shows the vault without waiting for the last update's author name", async () => {
    const [paper] = results.get('vault_publications')!.data as Record<string, unknown>[];
    results.set('vault_publications', { data: [{ ...paper, updated_by: 'user-2' }], error: null });
    pendingTables.add('profiles');

    render(<VaultContentProvider><OpenVault vaultId="vault-1" /></VaultContentProvider>);

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(shown().papers).toBe(1);
  });
});

// Stand-ins for the vault page, which shows content and acts on it, and for a component that only
// acts. Each counts its commits through React's Profiler.
const commits = { page: 0, actionsOnly: 0 };
function PageProbe({ vaultId }: { vaultId: string }) {
  const { publications } = useVaultContent();
  const { setCurrentVaultId } = useVaultContentActions();
  useEffect(() => {
    setCurrentVaultId(vaultId);
  }, [vaultId, setCurrentVaultId]);
  return <output data-testid="probe">{publications.map((pub) => pub.title).join(' | ')}</output>;
}
function ActionsProbe() {
  useVaultContentActions();
  return null;
}
const profiled = (id: keyof typeof commits, node: ReactNode) => (
  <Profiler id={id} onRender={() => { commits[id] += 1; }}>{node}</Profiler>
);

describe('VaultContentContext re-renders', () => {
  // The value used to be one object, rebuilt on every render of the provider, so the vault page
  // re-rendered for anything: a token refresh, the realtime connection coming up, a share.
  it('re-renders the vault page only for content it shows, and an actions-only component never', async () => {
    commits.page = 0;
    commits.actionsOnly = 0;
    render(
      <VaultContentProvider>
        {profiled('page', <PageProbe vaultId="vault-1" />)}
        {profiled('actionsOnly', <ActionsProbe />)}
      </VaultContentProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('probe').textContent).toBe('A paper'));
    await act(async () => {});
    const loaded = { ...commits };

    act(() => { auth.set({ id: 'user-1' }); }); // a token refresh: a new user object, the same user
    act(() => { realtime.statusCallbacks.at(-1)!('SUBSCRIBED'); });
    await act(async () => {
      await realtime.handlers.vault_shares({ eventType: 'INSERT', new: { id: 'share-1', vault_id: 'vault-1' }, old: {} });
    });
    expect(commits).toEqual(loaded);

    await act(async () => {
      await realtime.handlers.vault_publications({ eventType: 'UPDATE', new: { id: 'vp-1', title: 'Renamed live' }, old: {} });
    });
    // Realtime UPDATEs are applied together, after a short window.
    await waitFor(() => expect(screen.getByTestId('probe').textContent).toBe('Renamed live'));
    expect(commits.page).toBeGreaterThan(loaded.page);
    expect(commits.actionsOnly).toBe(loaded.actionsOnly);
  });

  // A bulk edit (the health check's apply) sends one UPDATE per paper; each used to re-render the
  // vault page on its own, which froze it on a large vault.
  it('applies a burst of realtime UPDATEs to the vault page in one re-render', async () => {
    commits.page = 0;
    render(<VaultContentProvider>{profiled('page', <PageProbe vaultId="vault-1" />)}</VaultContentProvider>);
    await waitFor(() => expect(screen.getByTestId('probe').textContent).toBe('A paper'));
    await act(async () => {});
    const before = commits.page;

    await act(async () => {
      for (let i = 1; i <= 5; i++) {
        await realtime.handlers.vault_publications({ eventType: 'UPDATE', new: { id: 'vp-1', title: `Edit ${i}` }, old: {} });
      }
    });
    expect(commits.page).toBe(before);
    await waitFor(() => expect(screen.getByTestId('probe').textContent).toBe('Edit 5'));
    expect(commits.page - before).toBe(1);
  });

  describe('paging (#295)', () => {
    function Query({ search, filtered }: { search?: string; filtered?: boolean }) {
      const { setQuery } = useVaultContentActions();
      return (
        <button onClick={() => setQuery({ search: search ?? '', filters: filtered ? [{ id: 'f', field: 'year', operator: 'greater_than', value: '2000' }] : [], sortBy: 'title', sortDirection: 'asc' })}>
          query
        </button>
      );
    }

    it('fetches the first page for a new search, filters or sort', async () => {
      render(<VaultContentProvider><OpenVault vaultId="vault-1" /><Query search="graph" /></VaultContentProvider>);
      await waitFor(() => expect(shown().papers).toBe(1));
      fireEvent.click(screen.getByRole('button', { name: 'query' }));
      await waitFor(() => expect(rpcCalls.some((call) => (call.args as { p_query?: string }).p_query === 'graph')).toBe(true));
      expect(rpcCalls.find((call) => (call.args as { p_query?: string }).p_query === 'graph')?.args).toMatchObject({ p_sort: 'title', p_direction: 'asc', p_after: null });
    });

    it("doesn't put a paper added elsewhere into a filtered list", async () => {
      render(<VaultContentProvider><OpenVault vaultId="vault-1" /><Query filtered /></VaultContentProvider>);
      await waitFor(() => expect(shown().papers).toBe(1));
      fireEvent.click(screen.getByRole('button', { name: 'query' }));
      await waitFor(() => expect(rpcCalls.some((call) => Array.isArray((call.args as { p_filters?: unknown[] }).p_filters) && (call.args as { p_filters: unknown[] }).p_filters.length === 1)).toBe(true));
      await waitFor(() => expect(shown().papers).toBe(1));
      await act(async () => { await realtime.handlers.vault_publications({ eventType: 'INSERT', new: { id: 'vp-new', vault_id: 'vault-1', title: 'New', authors: [], created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' }, old: {} }); });
      expect(shown().papers).toBe(1);
    });

    it('loads the whole vault, its relations a range at a time, only when asked', async () => {
      function Whole() {
        const { ensureWholeVault } = useVaultContentActions();
        const { wholeVault } = useVaultContent();
        return <><button onClick={() => void ensureWholeVault()}>whole</button><output data-testid="whole">{wholeVault ? wholeVault.publications.length : 'none'}</output></>;
      }
      render(<VaultContentProvider><OpenVault vaultId="vault-1" /><Whole /></VaultContentProvider>);
      await waitFor(() => expect(shown().papers).toBe(1));
      expect(screen.getByTestId('whole').textContent).toBe('none');
      expect(rpcCalls.some((call) => call.fn === 'relations_for_papers')).toBe(false);
      fireEvent.click(screen.getByRole('button', { name: 'whole' }));
      await waitFor(() => expect(screen.getByTestId('whole').textContent).toBe('1'));
      expect(rpcCalls.some((call) => call.fn === 'relations_for_papers')).toBe(true);
    });

    it('loads the whole vault again after a change while it is wanted, showing the last copy meanwhile (#265)', async () => {
      function Whole() {
        const { setWholeVaultWanted } = useVaultContentActions();
        const { wholeVault } = useVaultContent();
        return (
          <>
            <button onClick={() => setWholeVaultWanted(true)}>want</button>
            <button onClick={() => setWholeVaultWanted(false)}>unwant</button>
            <output data-testid="whole">{wholeVault ? wholeVault.publications.length : 'none'}</output>
          </>
        );
      }
      // Loading the whole vault reads its relations; nothing else on the page does.
      const wholeLoads = () => rpcCalls.filter((call) => call.fn === 'relations_for_papers').length;
      const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
      render(<VaultContentProvider><OpenVault vaultId="vault-1" /><Whole /></VaultContentProvider>);
      await waitFor(() => expect(shown().papers).toBe(1));
      expect(screen.getByTestId('whole').textContent).toBe('none');
      expect(wholeLoads()).toBe(0);

      fireEvent.click(screen.getByRole('button', { name: 'want' }));
      await waitFor(() => expect(screen.getByTestId('whole').textContent).toBe('1'));
      const afterFirst = wholeLoads();
      expect(afterFirst).toBeGreaterThan(0);

      // The vault reloads: still wanted, so the whole vault loads again, the last copy showing meanwhile.
      fireEvent.click(screen.getByRole('button', { name: 'refresh' }));
      expect(screen.getByTestId('whole').textContent).toBe('1');
      await waitFor(() => expect(wholeLoads()).toBeGreaterThan(afterFirst));
      expect(screen.getByTestId('whole').textContent).toBe('1');
      await settle();

      // No longer wanted: a reload marks it stale but doesn't load it.
      fireEvent.click(screen.getByRole('button', { name: 'unwant' }));
      const afterSecond = wholeLoads();
      fireEvent.click(screen.getByRole('button', { name: 'refresh' }));
      await settle();
      expect(wholeLoads()).toBe(afterSecond);
    });
  });
});

// The provider is mounted by the vault page, not the app (#266): it opens on the page's vault.
describe('VaultContentContext on the vault page', () => {
  function VaultPage({ vaultId }: { vaultId: string }) {
    return (
      <QueryClientProvider client={queryClient}>
        <RealVaultContentProvider vaultId={vaultId}><OpenVault vaultId={vaultId} /></RealVaultContentProvider>
      </QueryClientProvider>
    );
  }

  it('shows a cached vault on its first render and loads it once', async () => {
    setVaultContentSnapshot(queryClient, 'vault-1', {
      currentVault: { id: 'vault-1' }, publications: [{ id: 'vp-1' }, { id: 'vp-0' }], tags: [], publicationTags: [],
      paging: { query: DEFAULT_VAULT_QUERY, total: 2, vaultPaperCount: 2, nextCursor: null, relationCounts: {}, tagCounts: {} },
      vaultShares: [], pdfAssetsMap: {},
    }, 'user-1');

    render(<VaultPage vaultId="vault-1" />);

    expect(shown().papers).toBe(2);
    expect(screen.getByTestId('loading').textContent).toBe('false');
    await waitFor(() => expect(shown().papers).toBe(1));
    expect(loads()).toBe(1);
  });

  it("closes the vault's channels when the page is left", async () => {
    const { unmount } = render(<VaultPage vaultId="vault-1" />);
    await waitFor(() => expect(shown().papers).toBe(1));
    expect(realtime.opened).toBeGreaterThan(0);

    unmount();

    expect(realtime.removed).toBe(realtime.opened);
  });
});
