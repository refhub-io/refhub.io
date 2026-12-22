import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Vault } from '@/types/database';
import type { RelationshipSuggestion } from '@/lib/relationshipSuggestions';
import { AddImportDialog } from './AddImportDialog';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'user-1', email: 'user@example.com' }, session: null }),
}));

vi.mock('@/lib/bibtex', () => ({
  fetchDOIMetadata: vi.fn().mockResolvedValue({
    title: 'Resolved Paper',
    authors: ['Author One'],
    year: 2021,
    journal: 'Journal X',
    volume: '1',
    issue: '1',
    pages: '1-10',
    doi: '10.1/resolved',
    url: '',
    abstract: '',
    type: 'article',
  }),
  parseBibtex: vi.fn().mockReturnValue([]),
  generateBibtexKey: vi.fn().mockReturnValue('resolved2021'),
}));

const mockSearchPapersByTopic = vi.fn();
vi.mock('@/lib/semanticScholar', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/semanticScholar')>()),
  searchPapersByTopic: (...args: unknown[]) => mockSearchPapersByTopic(...args),
}));

// The library tab lists your papers a page at a time (#295); not exercised here.
vi.mock('@/hooks/usePagedLibrary', () => ({
  usePagedLibrary: () => ({
    papers: [], vaultsMap: {}, total: 0, loaded: true, loading: false,
    source: { total: 0, hasMore: false, loadingMore: false, loadMore: vi.fn(), loadAll: vi.fn(), onQueryChange: vi.fn() },
  }),
}));

// The duplicate check asks library_match_candidates (#295): this is its answer, or its error.
let candidatesAnswer: { data: unknown; error: unknown } = { data: { candidates: {}, papers: [], tags: {}, vaults: {} }, error: null };
const candidateCalls: unknown[] = [];

const mockShowToast = vi.fn();
const mockHandleError = vi.fn();
vi.mock('@/lib/toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/toast')>()),
  showToast: (...args: unknown[]) => mockShowToast(...args),
  handleError: (...args: unknown[]) => { mockHandleError(...args); return ''; },
}));

const mockFindRelationshipSuggestions = vi.fn();
vi.mock('@/lib/relationshipSuggestions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/relationshipSuggestions')>()),
  findRelationshipSuggestions: (...args: unknown[]) => mockFindRelationshipSuggestions(...args),
}));

const mockInsert = vi.fn();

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

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (fn: string, args: unknown) => {
      if (fn !== 'library_match_candidates') throw new Error(`unexpected ${fn}`);
      candidateCalls.push(args);
      return Promise.resolve(candidatesAnswer);
    },
    from: (table: string) => {
      if (table === 'vault_publications') {
        return makeQueryBuilder((calls) => {
          if (calls.some((c) => c.method === 'eq' && c.args[0] === 'original_publication_id')) {
            return { data: { id: 'new-copy-id' }, error: null };
          }
          return {
            data: [
              { id: 'new-copy-id', title: 'Resolved Paper', doi: '10.1/resolved', created_by: 'user-1', authors: [] },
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
  sourcePublicationId: '__pending__:10.1/resolved',
  sourceTitle: 'Resolved Paper',
  targetPublicationId: 'other-pub-id',
  targetTitle: 'Other Paper In Vault',
  discoveredVia: 'references',
};

const renderDialog = (onImport = vi.fn().mockResolvedValue(['canonical-pub-id'])) => {
  const onOpenChange = vi.fn();
  const { rerender } = render(
    <AddImportDialog
      open
      onOpenChange={onOpenChange}
      vaults={[mockVault]}
      currentVaultId="vault-1"
      onImport={onImport}
    />,
  );
  const setOpen = (open: boolean) => rerender(
    <AddImportDialog
      open={open}
      onOpenChange={onOpenChange}
      vaults={[mockVault]}
      currentVaultId="vault-1"
      onImport={onImport}
    />,
  );
  return { onOpenChange, onImport, setOpen };
};

const lookupOneDoiPaper = async () => {
  fireEvent.mouseDown(screen.getByRole('tab', { name: /doi/i }));
  fireEvent.change(screen.getByPlaceholderText(/10\.\d{4,9}|doi\.org/i), { target: { value: '10.1/resolved' } });
  fireEvent.click(screen.getByRole('button', { name: /^lookup$/i }));
  await screen.findByText('Resolved Paper');
};

describe('AddImportDialog — pre-import relationship scan (ephemeral, single paper + vault)', () => {
  beforeEach(() => {
    mockFindRelationshipSuggestions.mockReset();
    mockInsert.mockReset();
    mockInsert.mockResolvedValue({ data: null, error: null });
  });

  it('shows a scan button once a single DOI-bearing paper is looked up with a target vault already chosen', async () => {
    renderDialog();
    await lookupOneDoiPaper();

    expect(screen.getByRole('button', { name: /^scan$/i })).toBeInTheDocument();
  });

  it('scanning finds suggestions; approving stages them without writing to the DB yet', async () => {
    mockFindRelationshipSuggestions.mockResolvedValue([mockSuggestion]);
    renderDialog();
    await lookupOneDoiPaper();

    fireEvent.click(screen.getByRole('button', { name: /^scan$/i }));

    await screen.findByText('Other Paper In Vault');
    expect(mockFindRelationshipSuggestions).toHaveBeenCalledWith(
      { id: '__pending__:10.1/resolved', doi: '10.1/resolved', title: 'Resolved Paper' },
      expect.any(Array),
      [],
    );

    fireEvent.click(screen.getByRole('button', { name: 'approve' }));

    expect(mockInsert).not.toHaveBeenCalled();
    expect(await screen.findByText(/1 staged/i)).toBeInTheDocument();
  });

  it('committing a staged suggestion on import reconciles the placeholder id to the real vault copy id', async () => {
    mockFindRelationshipSuggestions.mockResolvedValue([mockSuggestion]);
    const { onOpenChange } = renderDialog();
    await lookupOneDoiPaper();

    fireEvent.click(screen.getByRole('button', { name: /^scan$/i }));
    await screen.findByText('Other Paper In Vault');
    fireEvent.click(screen.getByRole('button', { name: 'approve' }));

    fireEvent.click(screen.getByRole('button', { name: /import_1_paper/i }));

    await waitFor(() => expect(mockInsert).toHaveBeenCalledWith([
      {
        publication_id: 'new-copy-id',
        related_publication_id: 'other-pub-id',
        relation_type: 'cites',
        created_by: 'user-1',
      },
    ]));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('dismissing a suggestion never stages or commits it', async () => {
    mockFindRelationshipSuggestions.mockResolvedValue([mockSuggestion]);
    renderDialog();
    await lookupOneDoiPaper();

    fireEvent.click(screen.getByRole('button', { name: /^scan$/i }));
    await screen.findByText('Other Paper In Vault');
    fireEvent.click(screen.getByRole('button', { name: 'dismiss' }));

    expect(screen.queryByText('Other Paper In Vault')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /import_1_paper/i }));
    await waitFor(() => expect(mockInsert).not.toHaveBeenCalled());
  });

  it('does not offer a scan for a batch of more than one paper', async () => {
    renderDialog();
    await lookupOneDoiPaper();
    // Force a two-paper batch by re-resolving the same DOI a second time —
    // the preview list doesn't dedupe, so this queues a second entry.
    fireEvent.change(screen.getByPlaceholderText(/10\.\d{4,9}|doi\.org/i), { target: { value: '10.1/resolved' } });
    fireEvent.click(screen.getByRole('button', { name: /^lookup$/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: /import_2_papers/i })).toBeInTheDocument());

    expect(screen.queryByRole('button', { name: /^scan$/i })).not.toBeInTheDocument();
  });

  it('resets scan/staged state when the dialog is closed via a non-import path (X/Escape/outside-click)', async () => {
    mockFindRelationshipSuggestions.mockResolvedValue([mockSuggestion]);
    const { setOpen } = renderDialog();
    await lookupOneDoiPaper();
    fireEvent.click(screen.getByRole('button', { name: /^scan$/i }));
    await screen.findByText('Other Paper In Vault');
    fireEvent.click(screen.getByRole('button', { name: 'approve' }));

    // Radix forwards Escape/outside-click/X through the same onOpenChange(false)
    // path as this dialog's wrapper intercepts — simulate that directly.
    setOpen(false);
    setOpen(true);

    expect(screen.queryByText(/staged/i)).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /library/i })).toBeInTheDocument();
  });
});

describe('manual tab: fill_from_doi (#308)', () => {
  it('fills the empty fields from the DOI and keeps what was typed', async () => {
    renderDialog();
    fireEvent.mouseDown(screen.getByRole('tab', { name: /manual/i }));
    fireEvent.click(screen.getByRole('tab', { name: /manual/i }));
    const title = await screen.findByPlaceholderText('paper title');
    fireEvent.change(title, { target: { value: 'My Own Title' } });
    fireEvent.change(screen.getByLabelText('manual doi'), { target: { value: '10.1/resolved' } });
    fireEvent.click(screen.getByRole('button', { name: 'fill_from_doi' }));
    await waitFor(() => expect(screen.getByPlaceholderText('journal name')).toHaveValue('Journal X'));
    expect(title).toHaveValue('My Own Title');
    expect(screen.getByPlaceholderText('author 1, author 2, ...')).toHaveValue('Author One');
    expect(screen.getByPlaceholderText('2024')).toHaveValue(2021);
  });
});

describe('manual tab: find_by_title (#308)', () => {
  const match = {
    paperId: 'ss-1', title: 'Resolved Paper: The Full Title', authors: [{ name: 'Ada Match' }, { name: 'Bo Match' }],
    year: 2019, venue: 'Match Venue', citationCount: 3, externalIds: { DOI: '10.1/resolved' }, abstract: 'An abstract.', url: 'https://ss.test/p', openAccessPdfUrl: null,
  };
  const openManual = async () => {
    renderDialog();
    fireEvent.mouseDown(screen.getByRole('tab', { name: /manual/i }));
    fireEvent.click(screen.getByRole('tab', { name: /manual/i }));
    return screen.findByPlaceholderText('paper title');
  };
  beforeEach(() => { mockSearchPapersByTopic.mockReset(); mockShowToast.mockReset(); });

  it('searches once, on the button, not while typing', async () => {
    mockSearchPapersByTopic.mockResolvedValue([match]);
    const title = await openManual();
    fireEvent.change(title, { target: { value: 'resolved pa' } });
    fireEvent.change(title, { target: { value: 'resolved paper' } });
    expect(mockSearchPapersByTopic).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'find_by_title' }));
    expect(await screen.findByText('Resolved Paper: The Full Title')).toBeInTheDocument();
    expect(mockSearchPapersByTopic).toHaveBeenCalledTimes(1);
    expect(mockSearchPapersByTopic).toHaveBeenCalledWith('resolved paper', 5);
    expect(screen.getByText(/Ada Match et al\. • 2019 • Match Venue • doi:10\.1\/resolved/)).toBeInTheDocument();
  });

  it("picking a match takes its title, fills the empty fields, completes the rest from its DOI, and keeps what was typed", async () => {
    mockSearchPapersByTopic.mockResolvedValue([match]);
    const title = await openManual();
    fireEvent.change(title, { target: { value: 'resolved paper' } });
    fireEvent.change(screen.getByPlaceholderText('2024'), { target: { value: '2018' } });
    fireEvent.keyDown(title, { key: 'Enter' });
    fireEvent.click(await screen.findByText('Resolved Paper: The Full Title'));

    await waitFor(() => expect(screen.getByPlaceholderText('1-10')).toHaveValue('1-10'));
    expect(title).toHaveValue('Resolved Paper: The Full Title');
    expect(screen.getByLabelText('manual doi')).toHaveValue('10.1/resolved');
    expect(screen.getByPlaceholderText('journal name')).toHaveValue('Match Venue');
    expect(screen.getByPlaceholderText('author 1, author 2, ...')).toHaveValue('Ada Match, Bo Match');
    expect(screen.getByPlaceholderText('2024')).toHaveValue(2018);
    expect(screen.queryByTestId('manual-title-matches')).toBeNull();
    await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringMatching(/^Filled \d+ fields from the match$/) })));
  });

  it('says so when nothing matches, and when the search fails', async () => {
    mockSearchPapersByTopic.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('upstream down'));
    const title = await openManual();
    fireEvent.change(title, { target: { value: 'no such paper' } });
    fireEvent.click(screen.getByRole('button', { name: 'find_by_title' }));
    expect(await screen.findByText('// no matches found')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'find_by_title' }));
    expect(await screen.findByText(/\/\/ search failed: upstream down/)).toBeInTheDocument();
  });
});

describe('AddImportDialog — duplicate check on the server (#295)', () => {
  beforeEach(() => {
    candidateCalls.length = 0;
    mockShowToast.mockReset();
    mockHandleError.mockReset();
    candidatesAnswer = { data: { candidates: {}, papers: [], tags: {}, vaults: {} }, error: null };
  });

  it("flags a looked-up paper the server's candidates show is already in the library", async () => {
    candidatesAnswer = {
      data: {
        candidates: { 0: ['p-1'] },
        papers: [{ id: 'p-1', is_library_record: true, user_id: 'user-1', title: 'Resolved Paper', authors: ['Author One'], year: 2021, doi: '10.1/RESOLVED', created_at: '', updated_at: '' }],
        tags: {}, vaults: {},
      },
      error: null,
    };
    renderDialog();
    await lookupOneDoiPaper();
    expect(candidateCalls[0]).toEqual({ p_items: [{ key: '0', title: 'Resolved Paper', authors: ['Author One'], doi: '10.1/resolved' }] });
    await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Possible duplicate found' })));
  });

  it('a failed check warns and still adds the paper, unchecked', async () => {
    candidatesAnswer = { data: null, error: { message: 'boom' } };
    renderDialog();
    await lookupOneDoiPaper();
    expect(mockHandleError).toHaveBeenCalledWith({ message: 'boom' }, 'checking for duplicates in your library');
    expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'DOI resolved ✨' }));
  });
});
