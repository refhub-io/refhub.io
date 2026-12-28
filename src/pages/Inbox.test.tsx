import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { KeyboardProvider } from '@/contexts/KeyboardContext';
import { Inbox } from './Inbox';
import type { InboxItem } from '@/types/database';

function renderInbox() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <KeyboardProvider><Inbox /></KeyboardProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const mockItems = [{
  id: 'item-1', user_id: 'user-1', status: 'pending', source_type: 'manual', source_ref: 'Some Paper',
  parsed_fields: { title: 'Some Paper', authors: ['A'], year: 2020 },
  suggested_vault_id: null, suggested_tag_ids: null, duplicate_of_publication_id: null,
  filed_publication_id: null, duplicate_of_vault_publication_id: null, filed_vault_publication_id: null, sort_order: 0,
  created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
}];

const mockVaults = [{
  id: 'vault-1', user_id: 'user-1', name: 'My Vault', description: '', color: '#000',
  category: 'research', abstract: '', visibility: 'private', public_slug: null,
  archived_at: null, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
}];

const mockTags = [{
  id: 'tag-1', user_id: 'user-1', name: 'Important', color: '#ff0000',
  created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
}];

const mockAcceptItem = vi.fn();
let lastHints: Partial<InboxItem> | null = null;
// What library_match_candidates answers: the server's candidates for each item (#295).
let mockCandidates: { candidates: Record<string, string[]>; papers: unknown[]; tags: Record<string, string[]>; vaults: Record<string, string[]> } = { candidates: {}, papers: [], tags: {}, vaults: {} };

// updateItemHints is a real, stateful setter here (not a bare vi.fn()) so
// tests can exercise the actual feedback loop between Inbox.tsx's scoring
// effect and the items it reads back -- a bare no-op mock would hide the
// exact bug (an infinite loop when a suggestion legitimately scores to
// null/null) this file regression-tests below.
let updateItemHintsCallCount = 0;
let mockHintsError: Error | null = null;
// Inside the app shell (#511): the page asks it for the mobile menu.
vi.mock('@/components/layout/appShellContext', () => ({ useAppShell: () => ({ isMobileMenuOpen: false, openMobileMenu: () => {}, openCreateVault: () => {}, openEditVault: () => {}, onVaultsChanged: () => () => {}, setDropHandler: () => {} }), useShellDropHandler: () => {} }));
vi.mock('@/hooks/useNotifications', () => ({ useNotifications: () => ({ unreadCount: 0 }) }));
vi.mock('@/hooks/useInbox', () => ({
  useInbox: () => {
    const [items, setItems] = useState<InboxItem[]>(mockItems as InboxItem[]);
    const updateItemHints = async (id: string, hints: Partial<InboxItem>) => {
      updateItemHintsCallCount += 1;
      lastHints = hints;
      if (mockHintsError) throw mockHintsError;
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...hints } : item)));
    };
    return {
      items, loading: false, createItem: vi.fn(), updateItemHints,
      acceptItem: mockAcceptItem, rejectItem: vi.fn(), mergeItem: vi.fn(), postponeItem: vi.fn(), refresh: vi.fn(),
    };
  },
}));

vi.mock('@/hooks/useLibraryScope', () => ({
  useLibraryScope: () => ({
    vaults: mockVaults, ownedVaults: mockVaults, sharedVaults: [], sharedVaultRoles: {}, tags: mockTags, loading: false,
  }),
}));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user-1' }, session: null }) }));

vi.mock('@/hooks/useProfile', () => ({
  useProfile: () => ({ profile: null, loading: false, refetch: vi.fn() }),
}));

vi.mock('@/hooks/useVaults', () => ({
  useVaults: () => ({ ownedVaults: mockVaults, sharedVaults: [], sharedVaultRoles: {}, loading: false }),
  useInvalidateVaults: () => vi.fn(),
}));

// The page writes to Supabase itself only to save a vault it edits. Accepting goes
// through useInbox().acceptItem in one call, so these record any direct write or
// RPC the accept flow makes: there should be none (#225). Reads, like the
// sidebar's favorites and the scoring's candidate lookup, aren't recorded.
const mockWrite = vi.fn();
const mockRpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => ({
      select: vi.fn(),
      insert: (...args: unknown[]) => mockWrite(table, 'insert', ...args),
      update: (...args: unknown[]) => mockWrite(table, 'update', ...args),
      upsert: (...args: unknown[]) => mockWrite(table, 'upsert', ...args),
      delete: (...args: unknown[]) => mockWrite(table, 'delete', ...args),
    }),
    rpc: (fn: string, ...args: unknown[]) => {
      if (fn === 'library_match_candidates') return Promise.resolve({ data: mockCandidates, error: null });
      mockRpc(fn, ...args);
      return Promise.resolve({ data: null, error: null });
    },
  },
}));

const mockShowError = vi.fn();
const mockHandleError = vi.fn();
vi.mock('@/lib/toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/toast')>()),
  showError: (...args: unknown[]) => mockShowError(...args),
  handleError: (...args: unknown[]) => mockHandleError(...args),
}));

// Picks the vault and the tag for the item, then accepts it.
async function fileItem(user: ReturnType<typeof userEvent.setup>) {
  // Radix's Popover close-on-blur behavior in jsdom means fireEvent.click
  // is unreliable for driving them (the popover can close before the tag's own
  // click handler runs) — userEvent drives realistic pointer/focus sequences instead.
  await user.click(screen.getByRole('combobox', { name: /vault/i }));
  await user.click(await screen.findByRole('option', { name: 'My Vault' }));
  await user.click(screen.getByRole('button', { name: /select_tags/i }));
  await user.click(await screen.findByRole('button', { name: '#Important' }));
  const acceptButton = await screen.findByRole('button', { name: /accept/i });
  await waitFor(() => expect(acceptButton).not.toBeDisabled());
  await user.click(acceptButton);
}

describe('Inbox page', () => {
  beforeEach(() => {
    updateItemHintsCallCount = 0;
    lastHints = null;
    mockHintsError = null;
    mockCandidates = { candidates: {}, papers: [], tags: {}, vaults: {} };
    mockAcceptItem.mockReset();
    mockWrite.mockClear();
    mockRpc.mockClear();
    mockShowError.mockClear();
    mockHandleError.mockClear();
  });

  it('renders the capture form and the pending queue', async () => {
    renderInbox();
    expect(screen.getByRole('tab', { name: /doi/i })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Some Paper')).toBeInTheDocument());
  });

  it('accept files the item in one call, with the chosen vault and tag', async () => {
    mockAcceptItem.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderInbox();
    await waitFor(() => expect(screen.getByText('Some Paper')).toBeInTheDocument());

    await fileItem(user);

    await waitFor(() => expect(mockAcceptItem).toHaveBeenCalledTimes(1));
    expect(mockAcceptItem).toHaveBeenCalledWith('item-1', 'vault-1', ['tag-1']);
    expect(mockWrite).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockShowError).not.toHaveBeenCalled();
  });

  it('a failed accept shows why', async () => {
    mockAcceptItem.mockRejectedValue({ code: '42501', message: "you can't add papers to this vault" });
    const user = userEvent.setup();
    renderInbox();
    await waitFor(() => expect(screen.getByText('Some Paper')).toBeInTheDocument());

    await fileItem(user);

    await waitFor(() => expect(mockShowError).toHaveBeenCalledWith('Could not file paper into vault', "you can't add papers to this vault"));
  });

  it("flags a duplicate and suggests the vault and tags from the server's candidates, without loading the library", async () => {
    mockCandidates = {
      candidates: { 'item-1': ['p-1'] },
      papers: [{ id: 'p-1', is_library_record: true, user_id: 'user-1', title: 'Some Paper', authors: ['A'], year: 2020, created_at: '', updated_at: '' }],
      tags: { 'p-1': ['tag-1'] },
      vaults: { 'p-1': ['vault-1'] },
    };
    renderInbox();
    await waitFor(() => expect(updateItemHintsCallCount).toBe(1));
    expect(lastHints).toEqual({ duplicate_of_publication_id: 'p-1', duplicate_of_vault_publication_id: null, suggested_vault_id: 'vault-1', suggested_tag_ids: ['tag-1'] });
    expect(mockRpc).not.toHaveBeenCalledWith('get_library', expect.anything());
  });

  it('flags a duplicate that exists only as a vault copy, in the copy column', async () => {
    mockCandidates = {
      candidates: { 'item-1': ['vp-1'] },
      papers: [{ id: 'vp-1', is_library_record: false, vault_id: 'vault-1', original_publication_id: null, title: 'Some Paper', authors: ['A'], year: 2020, created_at: '', updated_at: '' }],
      tags: { 'vp-1': [] },
      vaults: { 'vp-1': ['vault-1'] },
    };
    renderInbox();
    await waitFor(() => expect(updateItemHintsCallCount).toBe(1));
    expect(lastHints).toMatchObject({ duplicate_of_publication_id: null, duplicate_of_vault_publication_id: 'vp-1' });
  });

  it('says so when the suggestions cannot be saved', async () => {
    mockHintsError = new Error('violates foreign key constraint');
    renderInbox();
    await waitFor(() => expect(mockHandleError).toHaveBeenCalledWith(mockHintsError, 'saving the inbox suggestions'));
  });

  it('scores an item exactly once even when no vault/tag/duplicate match is found', async () => {
    // Regression test for an infinite-loop bug: a real "no match found"
    // result leaves both suggested_vault_id and duplicate_of_publication_id
    // null, indistinguishable from "not yet scored" if that's the only
    // signal used to skip already-scored items -- updateItemHints's own
    // write then re-triggers the scoring effect forever. mockItems / the
    // server's candidates (none) are set up so nothing can possibly match,
    // deliberately hitting that null/null case.
    renderInbox();
    await waitFor(() => expect(screen.getByText('Some Paper')).toBeInTheDocument());
    await waitFor(() => expect(updateItemHintsCallCount).toBe(1));

    // Give any runaway effect a chance to fire again before asserting it stayed put.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(updateItemHintsCallCount).toBe(1);
  });
});
