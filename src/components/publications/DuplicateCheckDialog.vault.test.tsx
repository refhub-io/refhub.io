// find_duplicates in a vault: copies there merge into one; "also merge in all_papers" is a checkbox,
// off by default, only for copies of two different papers in your own library.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Publication, Vault } from '@/types/database';
import { readFileSync } from 'node:fs';

const merge = vi.hoisted(() => ({ executeVaultMergePlan: vi.fn(), executeMergePlan: vi.fn() }));
vi.mock('@/lib/dupeMerge', async (orig) => ({ ...(await orig<typeof import('@/lib/dupeMerge')>()), ...merge }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
const pdfs = vi.hoisted(() => ({ loadStoredPdfs: vi.fn() }));
vi.mock('@/lib/mergePdfs', async (orig) => ({ ...(await orig<typeof import('@/lib/mergePdfs')>()), ...pdfs }));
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
  it('a scan that finds none: bibbi approving, and // no duplicates found', async () => {
    render(
      <DuplicateCheckDialog
        open onOpenChange={vi.fn()} vaults={[{ id: 'v1', name: 'A vault' } as Vault]} vaultCopies={[]} onMergeComplete={vi.fn()}
        publications={[copy('a', null, { title: 'Sparse attention for long documents', doi: '10.1/aaa', authors: ['Ada Lovelace'], year: 2019 }), copy('b', null, { title: 'Soil microbes in alpine meadows', doi: '10.2/bbb', authors: ['Grace Hopper'], year: 2023 })]}
        scope={{ vaultId: 'v1', userId: 'me', loadLibrary: vi.fn(async () => library) }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /scan_vault \(2 papers\)/ }));
    expect(await screen.findByText('// no duplicates found')).toBeInTheDocument();
    expect((document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null)).toBe('approval');
  });
});

beforeEach(() => { merge.executeVaultMergePlan.mockReset().mockResolvedValue(undefined); merge.executeMergePlan.mockReset(); pdfs.loadStoredPdfs.mockReset().mockResolvedValue({}); });

describe('A and B, tints, one type scale', () => {
  it('the papers are A and B everywhere: the review list, the cards, each field option', async () => {
    await openResolve([copy('k', 'Ok', { journal: 'NeurIPS' }), copy('d', 'Od', { journal: 'ICML' })]);
    const cards = screen.getAllByRole('radio');
    expect(cards.map((c) => c.querySelector('[data-letter]')?.textContent)).toEqual(['A', 'B']);
    // every option of a field choice starts with its paper's letter
    const options = screen.getAllByRole('button', { name: /^[AB] (NeurIPS|ICML)$/ });
    expect(options.map((o) => o.querySelector('[data-letter]')?.textContent).sort()).toEqual(['A', 'B']);
  });

  it('green for what is kept or accepted, orange for what is merged away', async () => {
    await openResolve([copy('k', 'Ok', { journal: 'NeurIPS' }), copy('d', 'Od', { journal: 'ICML' })]);
    const [a, b] = screen.getAllByRole('radio');
    const kept = a.getAttribute('aria-checked') === 'true' ? a : b;
    const gone = kept === a ? b : a;
    expect(kept.className).toContain('neon-green');
    expect(gone.className).toContain('neon-orange');
    expect(kept.querySelector('[data-letter]')!.className).toContain('neon-green');
    expect(gone.querySelector('[data-letter]')!.className).toContain('neon-orange');
    const picked = screen.getAllByRole('button', { name: /^[AB] (NeurIPS|ICML)$/ }).find((o) => o.getAttribute('aria-pressed') === 'true')!;
    expect(picked.className).toContain('neon-green');
    // switching the kept paper swaps the tints
    fireEvent.click(gone);
    expect(gone.className).toContain('neon-green');
    expect(kept.className).toContain('neon-orange');
  });

  it('the review list marks each pair A and B', async () => {
    render(<DuplicateCheckDialog open onOpenChange={vi.fn()} publications={[copy('k', 'Ok'), copy('d', 'Od')]} vaults={[{ id: 'v1', name: 'A vault' } as Vault]} vaultCopies={[]} onMergeComplete={vi.fn()} scope={{ vaultId: 'v1', userId: 'me', loadLibrary: vi.fn(async () => library) }} />);
    fireEvent.click(screen.getByRole('button', { name: /scan_vault/ }));
    await screen.findByRole('button', { name: /resolve/ });
    expect([...document.querySelectorAll('[role=dialog] [data-letter]')].map((e) => e.textContent)).toEqual(['A', 'B']);
  });

  it('one type scale and soft corners: no 10px text, no sharp rounded options', () => {
    for (const f of ['DuplicateCheckDialog.tsx', 'MergeCandidateCards.tsx', 'MergePdfChoice.tsx']) {
      const src = readFileSync(`src/components/publications/${f}`, 'utf8');
      expect(src, f).not.toContain('text-[10px]');
      expect(src, f).not.toMatch(/["'`\s]rounded["'`\s]/);
    }
  });
});

describe('short copy', () => {
  it('the merge view: short headings, and card rows empty on both sides are left out', async () => {
    await openResolve([copy('k', 'Ok'), copy('d', 'Od')]);
    expect(screen.getByText('// pick what to keep')).toBeInTheDocument();
    expect(screen.getByText('// which to keep')).toBeInTheDocument();
    expect(screen.getByText('// no differing fields')).toBeInTheDocument();
    const cards = screen.getAllByRole('radio');
    expect(cards.map((c) => c.querySelector('[data-role-label]')?.textContent)).toEqual(['keep', 'merge away']);
    // neither copy has a venue: no "—" row for it
    expect(cards[0].querySelector('[data-line=venue]')).toBeNull();
    expect(cards[0].querySelector('[data-line=doi]')).not.toBeNull();
  });
});

describe('stored pdfs in a merge', () => {
  const K = 'https://drive.example/k.pdf', D = 'https://drive.example/d.pdf';
  it('both copies have one: the person picks which to keep, each with a link to open it; picking the other copy\'s tells the database', async () => {
    pdfs.loadStoredPdfs.mockResolvedValue({ k: K, d: D });
    const { onMergeComplete } = await openResolve([copy('k', 'Ok'), copy('d', 'Od')]);
    expect(await screen.findByText('// which pdf to keep')).toBeInTheDocument();
    expect(pdfs.loadStoredPdfs).toHaveBeenCalledWith(['k', 'd'], 'vault');
    const kept = screen.getByRole('button', { name: /^[AB] kept$/ });
    const other = screen.getByRole('button', { name: /^[AB] merged away$/ });
    expect(kept).toHaveAttribute('aria-pressed', 'true'); // the kept copy's by default
    const links = screen.getAllByRole('link', { name: /open pdf/ });
    expect(links.map((a) => a.getAttribute('href')).sort()).toEqual([D, K]);
    expect(links.every((a) => a.getAttribute('target') === '_blank' && a.getAttribute('rel')?.includes('noopener'))).toBe(true);
    fireEvent.click(other);
    expect(other).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /^merge/ }));
    await waitFor(() => expect(merge.executeVaultMergePlan).toHaveBeenCalled());
    expect(merge.executeVaultMergePlan.mock.calls[0][0]).toMatchObject({ keepCopyId: 'k', dropCopyId: 'd', takeDropPdf: true });
    await waitFor(() => expect(onMergeComplete).toHaveBeenCalledWith(expect.objectContaining({ survivorId: 'k', pdfUrl: D })));
  });

  it('only the merged-away copy has one: it carries over, said with a link, no choice to make', async () => {
    pdfs.loadStoredPdfs.mockResolvedValue({ d: D });
    const { onMergeComplete } = await openResolve([copy('k', 'Ok'), copy('d', 'Od')]);
    expect(await screen.findByText(/pdf carries over/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /open pdf/ })).toHaveAttribute('href', D);
    expect(screen.queryByRole('button', { name: /^[AB] (kept|merged away)$/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^merge/ }));
    await waitFor(() => expect(onMergeComplete).toHaveBeenCalledWith(expect.objectContaining({ pdfUrl: D })));
    expect(merge.executeVaultMergePlan.mock.calls[0][0].takeDropPdf).toBeFalsy();
  });

  it('while the pdfs are being checked the merge waits, so a choice is never skipped', async () => {
    let done: (v: Record<string, string>) => void = () => {};
    pdfs.loadStoredPdfs.mockReturnValue(new Promise((r) => { done = r; }));
    await openResolve([copy('k', 'Ok'), copy('d', 'Od')]);
    expect(screen.getByText(/checking pdfs/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^merge/ })).toBeDisabled();
    done({});
    await waitFor(() => expect(screen.getByRole('button', { name: /^merge/ })).toBeEnabled());
  });

  it('when they can\'t be checked it says so, and the merge keeps the kept copy\'s pdf (the database rule)', async () => {
    pdfs.loadStoredPdfs.mockRejectedValue(new Error('permission denied'));
    await openResolve([copy('k', 'Ok'), copy('d', 'Od')]);
    expect(await screen.findByText(/couldn't check the pdfs: permission denied/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^merge/ })).toBeEnabled();
  });

  it('in all papers: the library papers\' stored pdfs, and picking the duplicate\'s sends takeLoserPdf', async () => {
    pdfs.loadStoredPdfs.mockResolvedValue({ Ok: K, Od: D });
    merge.executeMergePlan.mockResolvedValue(undefined);
    const onMergeComplete = vi.fn();
    render(<DuplicateCheckDialog open onOpenChange={vi.fn()} publications={[copy('Ok', null, { created_at: '2026-01-01' }), copy('Od', null, { created_at: '2026-01-02' })]} vaults={[]} vaultCopies={[]} onMergeComplete={onMergeComplete} />);
    fireEvent.click(screen.getByRole('button', { name: /^scan/ }));
    fireEvent.click(await screen.findByRole('button', { name: /resolve/ }));
    expect(await screen.findByText('// which pdf to keep')).toBeInTheDocument();
    expect(pdfs.loadStoredPdfs).toHaveBeenCalledWith(['Ok', 'Od'], 'library');
    fireEvent.click(screen.getByRole('button', { name: /^[AB] duplicate$/ }));
    fireEvent.click(screen.getByRole('button', { name: /^merge/ }));
    await waitFor(() => expect(merge.executeMergePlan).toHaveBeenCalled());
    expect(merge.executeMergePlan.mock.calls[0][0]).toMatchObject({ survivorId: 'Ok', loserId: 'Od', takeLoserPdf: true });
    await waitFor(() => expect(onMergeComplete).toHaveBeenCalledWith(expect.objectContaining({ pdfUrl: D })));
  });

  it('a pdf link that differs is a field choice, and each side can be opened to compare', async () => {
    await openResolve([copy('k', 'Ok', { pdf_url: 'https://arxiv.org/pdf/1.pdf' }), copy('d', 'Od', { pdf_url: 'https://example.org/2.pdf' })]);
    const links = await screen.findAllByRole('link', { name: /open link/ });
    expect(links.map((a) => a.getAttribute('href')).sort()).toEqual(['https://arxiv.org/pdf/1.pdf', 'https://example.org/2.pdf']);
  });
});

describe('DuplicateCheckDialog in a vault', () => {
  it('nothing is cut, on phones or desktop: one scroll, and the merge actions stay at the bottom', async () => {
    await openResolve([copy('k', 'Ok'), copy('d', 'Od')]);
    const actions = screen.getByRole('button', { name: /^merge/ }).parentElement!;
    expect(actions.className).toMatch(/(^| )sticky( |$)/);
    expect(actions.className).toMatch(/(^| )bottom-0( |$)/);
    // the choices flow in the dialog's one scroll: no box scrolling inside it
    const fields = document.querySelector('[data-merge-fields]')!;
    expect(fields.className).not.toMatch(/max-h-|overflow-y-auto/);
    // and nothing shows through under them: the scroll area has no bottom padding in this view
    expect(actions.closest('.overflow-y-auto')!.className).toContain('pb-0');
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
    await waitFor(() => expect(screen.getByText('only for copies of two different library papers.')).toBeInTheDocument());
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
    expect(screen.getByRole('button', { name: /scan_library \(3 papers\)/ })).toBeInTheDocument();
    expect(screen.getByText("// 2 vault copies aren't scanned: merge them in their vault")).toBeInTheDocument();
  });
});
