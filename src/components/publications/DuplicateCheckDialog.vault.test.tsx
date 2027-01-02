// find_duplicates in a vault: copies there merge into one; "also merge in all_papers" is a checkbox,
// off by default, available only when both copies come from two papers in your own library.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Publication, Vault } from '@/types/database';

const merge = vi.hoisted(() => ({ executeVaultMergePlan: vi.fn(), executeMergePlan: vi.fn() }));
vi.mock('@/lib/dupeMerge', async (orig) => ({ ...(await orig<typeof import('@/lib/dupeMerge')>()), ...merge }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
const { DuplicateCheckDialog } = await import('./DuplicateCheckDialog');

const copy = (id: string, original: string | null, over: Record<string, unknown> = {}) =>
  ({ id, title: 'Attention is all you need', authors: ['Ashish Vaswani'], year: 2017, doi: '10.5555/3295222', created_at: `2026-01-0${id === 'k' ? 1 : 2}`, user_id: 'me', original_publication_id: original, ...over }) as unknown as Publication;
const library = {
  originals: [copy('Ok', null), copy('Od', null)],
  links: [{ id: 'k', vault_id: 'v1', original_publication_id: 'Ok' }, { id: 'd', vault_id: 'v1', original_publication_id: 'Od' }, { id: 'b', vault_id: 'v2', original_publication_id: 'Od' }],
};

const openResolve = async (pubs: Publication[], loadLibrary = vi.fn(async () => library)) => {
  const onMergeComplete = vi.fn();
  render(
    <DuplicateCheckDialog
      open onOpenChange={vi.fn()} publications={pubs} vaults={[{ id: 'v1', name: 'A vault' } as Vault]} vaultCopies={[]}
      onMergeComplete={onMergeComplete}
      scope={{ vaultId: 'v1', userId: 'me', loadLibrary }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /scan_vault \(2 papers\)/ }));
  fireEvent.click(await screen.findByRole('button', { name: /resolve/ }));
  return { onMergeComplete, loadLibrary };
};

describe('no duplicates', () => {
  it('a scan that finds none: bibbi approving, and // no_duplicates_found_above_threshold', async () => {
    render(
      <DuplicateCheckDialog
        open onOpenChange={vi.fn()} vaults={[{ id: 'v1', name: 'A vault' } as Vault]} vaultCopies={[]} onMergeComplete={vi.fn()}
        publications={[copy('a', null, { title: 'Sparse attention for long documents', doi: '10.1/aaa', authors: ['Ada Lovelace'], year: 2019 }), copy('b', null, { title: 'Soil microbes in alpine meadows', doi: '10.2/bbb', authors: ['Grace Hopper'], year: 2023 })]}
        scope={{ vaultId: 'v1', userId: 'me', loadLibrary: vi.fn(async () => library) }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /scan_vault \(2 papers\)/ }));
    expect(await screen.findByText('// no_duplicates_found_above_threshold')).toBeInTheDocument();
    expect((document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null)).toBe('approval');
  });
});

beforeEach(() => { merge.executeVaultMergePlan.mockReset().mockResolvedValue(undefined); merge.executeMergePlan.mockReset(); });

describe('DuplicateCheckDialog in a vault', () => {
  it('on phones nothing is cut: the merge actions stay at the bottom of the screen, and the lists flow in one scroll', async () => {
    await openResolve([copy('k', 'Ok'), copy('d', 'Od')]);
    const mergeButton = screen.getByRole('button', { name: /^merge/ });
    const actions = mergeButton.parentElement!;
    expect(actions.className).toContain('max-sm:sticky');
    expect(actions.className).toContain('max-sm:bottom-0');
    // the field choices scroll in their own box only from sm up
    const fields = document.querySelector('[data-merge-fields]')!;
    expect(fields.className).toContain('sm:max-h-[300px]');
    expect(fields.className).not.toMatch(/(^| )max-h-\[300px\]/);
  });

  it('merges the two copies in this vault only, by default', async () => {
    const { onMergeComplete } = await openResolve([copy('k', 'Ok'), copy('d', 'Od')]);
    const box = await screen.findByRole('checkbox', { name: /also merge in all_papers/ });
    await waitFor(() => expect(box).toBeEnabled());
    expect(box).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /^merge/ }));
    await waitFor(() => expect(merge.executeVaultMergePlan).toHaveBeenCalled());
    const [plan, lib] = merge.executeVaultMergePlan.mock.calls[0];
    expect(plan).toMatchObject({ vaultId: 'v1', keepCopyId: 'k', dropCopyId: 'd' });
    expect(lib).toBeNull();
    expect(merge.executeMergePlan).not.toHaveBeenCalled();
    // the page is told exactly what changed, so it can update without loading the vault again
    expect(onMergeComplete).toHaveBeenCalledWith(expect.objectContaining({ survivorId: 'k', loserId: 'd', survivorPatch: expect.any(Object) }));
  });

  it('with "also merge in all_papers" ticked, the library papers merge too, in the same call', async () => {
    await openResolve([copy('k', 'Ok'), copy('d', 'Od')]);
    const box = await screen.findByRole('checkbox', { name: /also merge in all_papers/ });
    await waitFor(() => expect(box).toBeEnabled());
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: /^merge/ }));
    await waitFor(() => expect(merge.executeVaultMergePlan).toHaveBeenCalled());
    expect(merge.executeVaultMergePlan.mock.calls[0][1]).toMatchObject({ survivorId: 'Ok', loserId: 'Od', repointCopyIds: ['b'] });
  });

  it("the checkbox is off, and says why, when both copies don't come from two papers of yours", async () => {
    await openResolve([copy('k', 'Ok'), copy('d', 'Ok')]);
    const box = await screen.findByRole('checkbox', { name: /also merge in all_papers/ });
    await waitFor(() => expect(screen.getByText(/only when both copies come from two different papers in your library/)).toBeInTheDocument());
    expect(box).toBeDisabled();
  });

  it("doesn't offer the library's per-vault picker", async () => {
    await openResolve([copy('k', 'Ok'), copy('d', 'Od')]);
    expect(screen.queryByText(/both_papers_live_in_these_vaults/)).toBeNull();
  });
});

describe('DuplicateCheckDialog in all_papers', () => {
  it("counts your library papers, and says the vault copies it leaves out are merged in their vault", () => {
    const lib = (id: string) => ({ id, title: `Paper ${id}`, authors: [], year: 2020, created_at: '2026-01-01', user_id: 'me', original_publication_id: null }) as unknown as Publication;
    render(
      <DuplicateCheckDialog
        open onOpenChange={vi.fn()} vaults={[]} onMergeComplete={vi.fn()}
        publications={[lib('a'), lib('b'), lib('c'), lib('x'), lib('y')]}
        vaultCopies={[{ id: 'x', vault_id: 'v1', original_publication_id: null }, { id: 'y', vault_id: 'v2', original_publication_id: null }]}
      />,
    );
    expect(screen.getByRole('button', { name: /scan_library \(3 of your papers\)/ })).toBeInTheDocument();
    expect(screen.getByText(/2 copies in vaults aren't scanned here/)).toBeInTheDocument();
  });
});
