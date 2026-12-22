import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Publication, Vault } from '@/types/database';
import type { RelationshipSuggestion } from '@/lib/relationshipSuggestions';
import { ExistingPaperSelector } from './ExistingPaperSelector';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'user-1', email: 'user@example.com' }, session: null }),
}));

// The library comes a page at a time from usePagedLibrary (#295); here, from this stand-in.
let libraryPapers: Publication[] = [];
let libraryVaults: Record<string, string[]> = {};
let libraryHasMore = false;
const mockOnQueryChange = vi.fn();
const mockLoadMore = vi.fn();
const pagedFor: (string | null)[] = [];
vi.mock('@/hooks/usePagedLibrary', () => ({
  usePagedLibrary: (userId: string | null) => {
    pagedFor.push(userId);
    return {
      papers: userId ? libraryPapers : [], vaultsMap: libraryVaults, total: 250, loaded: true, loading: false,
      source: { total: 250, hasMore: libraryHasMore, loadingMore: false, loadMore: mockLoadMore, loadAll: vi.fn(), onQueryChange: mockOnQueryChange },
    };
  },
}));

// The scan fetches the paper's citation graph once, then matches it against each vault (#222).
const mockFetchCitationGraph = vi.fn();
const mockFindRelationshipSuggestions = vi.fn();
vi.mock('@/lib/relationshipSuggestions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/relationshipSuggestions')>()),
  fetchCitationGraph: (...args: unknown[]) => mockFetchCitationGraph(...args),
  buildSuggestionsFromCitationGraph: (...args: unknown[]) => mockFindRelationshipSuggestions(...args),
}));

function makeQueryBuilder(resolve: (calls: { method: string; args: unknown[] }[]) => { data: unknown; error: unknown }) {
  const calls: { method: string; args: unknown[] }[] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'in', 'or']) {
    builder[method] = vi.fn((...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    });
  }
  builder.maybeSingle = vi.fn(() => Promise.resolve(resolve(calls)));
  builder.then = (onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
    Promise.resolve(resolve(calls)).then(onFulfilled, onRejected);
  return builder;
}

const mockInsert = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'vault_publications') {
        return makeQueryBuilder((calls) => {
          if (calls.some((c) => c.method === 'eq' && c.args[0] === 'original_publication_id')) {
            // Resolving the newly-created vault_publications copy's id, one per vault.
            const vaultId = calls.find((c) => c.method === 'eq' && c.args[0] === 'vault_id')?.args[1];
            return { data: { id: vaultId === 'vault-2' ? 'new-copy-id-2' : 'new-copy-id' }, error: null };
          }
          // Fetching the target vault's full publication list (scan, and
          // the post-add copy-id resolution's own eventual re-fetch).
          return {
            data: [
              { id: 'existing-copy-id', title: 'Selected Paper', doi: '10.1/selected', created_by: 'user-1', authors: [] },
              { id: 'other-pub-id', title: 'Other Paper In Vault', doi: '10.1/other', created_by: 'user-1', authors: [] },
            ],
            error: null,
          };
        });
      }
      if (table === 'publication_relations') {
        return { insert: (...args: unknown[]) => mockInsert(...args) };
      }
      return makeQueryBuilder(() => ({ data: [], error: null }));
    },
  },
}));

const basePublication: Publication = {
  id: 'lib-pub-1',
  user_id: 'user-1',
  title: 'Selected Paper',
  authors: ['Author One'],
  year: 2020,
  journal: null,
  volume: null,
  issue: null,
  pages: null,
  doi: '10.1/selected',
  url: null,
  abstract: null,
  pdf_url: null,
  bibtex_key: null,
  publication_type: 'article',
  notes: null,
  booktitle: null,
  chapter: null,
  edition: null,
  editor: null,
  howpublished: null,
  institution: null,
  number: null,
  organization: null,
  publisher: null,
  school: null,
  series: null,
  type: null,
  eid: null,
  isbn: null,
  issn: null,
  keywords: null,
  reading_state: 'unread',
  important: false,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const mockVault: Vault = {
  id: 'vault-1',
  user_id: 'user-1',
  name: 'Target Vault',
  description: '',
  color: '#a855f7',
  category: 'research',
  abstract: '',
  visibility: 'private',
  public_slug: null,
  bibbi_allowed: false, archived_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const mockSuggestion: RelationshipSuggestion = {
  sourcePublicationId: 'lib-pub-1',
  sourceTitle: 'Selected Paper',
  targetPublicationId: 'other-pub-id',
  targetTitle: 'Other Paper In Vault',
  discoveredVia: 'references',
};

const renderSelector = (overrides: Partial<Publication> = {}, onAddToVaults = vi.fn().mockResolvedValue(undefined), onDone = vi.fn(), vaults: Vault[] = [mockVault]) => {
  const publication = { ...basePublication, ...overrides };
  libraryPapers = [publication];
  const { rerender } = render(
    <ExistingPaperSelector
      vaults={vaults}
      currentVaultId={null}
      onAddToVaults={onAddToVaults}
      onDone={onDone}
      open
    />,
  );
  const setOpen = (open: boolean) => rerender(
    <ExistingPaperSelector
      vaults={vaults}
      currentVaultId={null}
      onAddToVaults={onAddToVaults}
      onDone={onDone}
      open={open}
    />,
  );
  return { onAddToVaults, onDone, publication, setOpen };
};

const selectPaperAndVault = async () => {
  fireEvent.click(await screen.findByText('Selected Paper'));
  fireEvent.click(await screen.findByText('Target Vault'));
};

describe('ExistingPaperSelector — pre-add relationship scan (ephemeral, single vault)', () => {
  beforeEach(() => {
    libraryVaults = {};
    libraryHasMore = false;
    mockOnQueryChange.mockReset();
    mockLoadMore.mockReset();
    pagedFor.length = 0;
    mockFindRelationshipSuggestions.mockReset();
    mockFetchCitationGraph.mockReset();
    mockFetchCitationGraph.mockResolvedValue({ references: [], citations: [] });
    mockInsert.mockReset();
    mockInsert.mockResolvedValue({ data: null, error: null });
  });

  it('shows a scan button once a DOI-bearing paper and exactly one vault are selected', async () => {
    renderSelector();
    await selectPaperAndVault();

    expect(screen.getByRole('button', { name: /^scan$/i })).toBeInTheDocument();
  });

  it('scanning finds suggestions; approving stages them without writing to the DB yet', async () => {
    mockFindRelationshipSuggestions.mockReturnValue([mockSuggestion]);
    renderSelector();
    await selectPaperAndVault();

    fireEvent.click(screen.getByRole('button', { name: /^scan$/i }));

    await screen.findByText('Other Paper In Vault');
    expect(mockFetchCitationGraph).toHaveBeenCalledWith('10.1/selected');
    expect(mockFindRelationshipSuggestions).toHaveBeenCalledWith(
      { id: 'lib-pub-1', title: 'Selected Paper' },
      { references: [], citations: [] },
      expect.any(Array),
      [],
    );

    fireEvent.click(screen.getByRole('button', { name: 'approve' }));

    expect(mockInsert).not.toHaveBeenCalled();
    expect(await screen.findByText(/1 staged/i)).toBeInTheDocument();
  });

  it('committing a staged suggestion on add reconciles the placeholder id to the real vault copy id', async () => {
    mockFindRelationshipSuggestions.mockReturnValue([mockSuggestion]);
    const { onDone } = renderSelector();
    await selectPaperAndVault();

    fireEvent.click(screen.getByRole('button', { name: /^scan$/i }));
    await screen.findByText('Other Paper In Vault');
    fireEvent.click(screen.getByRole('button', { name: 'approve' }));

    fireEvent.click(screen.getByRole('button', { name: /add_to_1_vault/i }));

    await waitFor(() => expect(mockInsert).toHaveBeenCalledWith([
      {
        publication_id: 'new-copy-id',
        related_publication_id: 'other-pub-id',
        relation_type: 'cites',
        created_by: 'user-1',
      },
    ]));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('dismissing a suggestion never stages or commits it', async () => {
    mockFindRelationshipSuggestions.mockReturnValue([mockSuggestion]);
    renderSelector();
    await selectPaperAndVault();

    fireEvent.click(screen.getByRole('button', { name: /^scan$/i }));
    await screen.findByText('Other Paper In Vault');
    fireEvent.click(screen.getByRole('button', { name: 'dismiss' }));

    expect(screen.queryByText('Other Paper In Vault')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /add_to_1_vault/i }));
    await waitFor(() => expect(mockInsert).not.toHaveBeenCalled());
  });

  it('does not offer a scan when the selected paper has no DOI', async () => {
    renderSelector({ doi: null });
    await selectPaperAndVault();

    expect(screen.queryByRole('button', { name: /^scan$/i })).not.toBeInTheDocument();
  });

  it('resets scan/staged state when the host dialog closes via a non-add path (X/Escape/outside-click)', async () => {
    mockFindRelationshipSuggestions.mockReturnValue([mockSuggestion]);
    const { setOpen } = renderSelector();
    await selectPaperAndVault();
    fireEvent.click(screen.getByRole('button', { name: /^scan$/i }));
    await screen.findByText('Other Paper In Vault');
    fireEvent.click(screen.getByRole('button', { name: 'approve' }));

    // Simulate the host dialog closing through a path that skips "add"
    // entirely (X button, Escape, outside click all just flip `open`).
    // The paper/vault selection itself is a separate concern and correctly
    // survives this — only the ephemeral scan state should clear.
    setOpen(false);
    setOpen(true);

    expect(screen.queryByText(/staged/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Other Paper In Vault')).not.toBeInTheDocument();
  });

  it('shows the search UI again after a successful add, not stale scan state', async () => {
    mockFindRelationshipSuggestions.mockReturnValue([mockSuggestion]);
    const { onDone } = renderSelector();
    await selectPaperAndVault();
    fireEvent.click(screen.getByRole('button', { name: /^scan$/i }));
    await screen.findByText('Other Paper In Vault');
    fireEvent.click(screen.getByRole('button', { name: 'approve' }));

    fireEvent.click(screen.getByRole('button', { name: /add_to_1_vault/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());

    expect(screen.getByText(/search your papers/i)).toBeInTheDocument();
    expect(screen.queryByText('Other Paper In Vault')).not.toBeInTheDocument();
  });
});

describe('ExistingPaperSelector — your papers a page at a time (#295)', () => {
  beforeEach(() => {
    libraryVaults = {};
    libraryHasMore = false;
    mockOnQueryChange.mockReset();
    mockLoadMore.mockReset();
    pagedFor.length = 0;
  });

  it('loads the library only while the dialog is open', () => {
    const { setOpen } = renderSelector();
    expect(pagedFor.at(-1)).toBe('user-1');
    setOpen(false);
    expect(pagedFor.at(-1)).toBeNull();
  });

  it('sends the search to the server, once typing stops', async () => {
    renderSelector();
    fireEvent.change(screen.getByPlaceholderText(/search by title or author/i), { target: { value: 'layout' } });
    await waitFor(() => expect(mockOnQueryChange).toHaveBeenLastCalledWith({ search: 'layout', filters: [], sortBy: 'created', sortDirection: 'desc' }));
  });

  it('offers to load more while there is more, saying how many of how many', () => {
    libraryHasMore = true;
    renderSelector();
    fireEvent.click(screen.getByRole('button', { name: /showing 1 of 250: load_more/ }));
    expect(mockLoadMore).toHaveBeenCalledTimes(1);
  });

  it('marks the vaults the selected paper is already in, from its page', async () => {
    libraryVaults = { 'lib-pub-1': ['vault-1'] };
    renderSelector();
    fireEvent.click(await screen.findByText('Selected Paper'));
    expect(screen.getByRole('button', { name: /Target Vault.*\(current\)/ })).toBeDisabled();
  });
});

describe('ExistingPaperSelector — scan across several vaults (#222)', () => {
  const secondVault: Vault = { ...mockVault, id: 'vault-2', name: 'Second Vault', color: '#22c55e' };
  const suggestionIn2: RelationshipSuggestion = { ...mockSuggestion, targetPublicationId: 'other-pub-in-2', targetTitle: 'Paper Only In Second' };
  beforeEach(() => {
    libraryVaults = {};
    mockFindRelationshipSuggestions.mockReset();
    mockFetchCitationGraph.mockReset();
    mockFetchCitationGraph.mockResolvedValue({ references: [], citations: [] });
    mockInsert.mockReset();
    mockInsert.mockResolvedValue({ data: null, error: null });
    // Each vault's papers are matched in turn: vault-1 finds the first paper, vault-2 the second.
    mockFindRelationshipSuggestions.mockReturnValueOnce([mockSuggestion]).mockReturnValueOnce([suggestionIn2]);
  });
  const selectBoth = async (onAddToVaults = vi.fn().mockResolvedValue(undefined)) => {
    const rendered = renderSelector({}, onAddToVaults, vi.fn(), [mockVault, secondVault]);
    fireEvent.click(await screen.findByText('Selected Paper'));
    fireEvent.click(await screen.findByText('Target Vault'));
    fireEvent.click(await screen.findByText('Second Vault'));
    return rendered;
  };

  it("offers one scan for every selected vault, fetching the paper's graph once", async () => {
    await selectBoth();
    fireEvent.click(screen.getByRole('button', { name: 'scan_2_vaults' }));
    expect(await screen.findByText('Paper Only In Second')).toBeInTheDocument();
    expect(mockFetchCitationGraph).toHaveBeenCalledTimes(1);
    expect(mockFindRelationshipSuggestions).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('pre-add-scan-vault-1').textContent).toContain('Other Paper In Vault');
    expect(screen.getByTestId('pre-add-scan-vault-2').textContent).toContain('Paper Only In Second');
    expect(screen.getByTestId('pre-add-scan-vault-2').textContent).toContain('Second Vault');
  });

  it("commits each vault's approvals against that vault's own new copy", async () => {
    const { onDone } = await selectBoth();
    fireEvent.click(screen.getByRole('button', { name: 'scan_2_vaults' }));
    await screen.findByText('Paper Only In Second');
    for (const button of screen.getAllByRole('button', { name: 'approve' })) fireEvent.click(button);
    expect(await screen.findByText(/2 staged/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /add_to_2_vaults/ }));
    await waitFor(() => expect(mockInsert).toHaveBeenCalledTimes(2));
    const rows = mockInsert.mock.calls.map(([r]) => r[0]);
    expect(rows).toEqual(expect.arrayContaining([
      { publication_id: 'new-copy-id', related_publication_id: 'other-pub-id', relation_type: 'cites', created_by: 'user-1' },
      { publication_id: 'new-copy-id-2', related_publication_id: 'other-pub-in-2', relation_type: 'cites', created_by: 'user-1' },
    ]));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it("deselecting a vault drops only its results; the other vault's approvals stay", async () => {
    await selectBoth();
    fireEvent.click(screen.getByRole('button', { name: 'scan_2_vaults' }));
    await screen.findByText('Paper Only In Second');
    fireEvent.click(within(screen.getByTestId('pre-add-scan-vault-1')).getByRole('button', { name: 'approve' }));
    fireEvent.click(screen.getByRole('button', { name: /Second Vault/ }));
    expect(screen.queryByText('Paper Only In Second')).toBeNull();
    expect(screen.getByText(/1 staged/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'scan' })).toBeInTheDocument();
  });
});
