import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Candidate, ExpandSource } from '@/lib/cascadeExpansion';

const requestExpand = vi.hoisted(() => vi.fn());
vi.mock('@/lib/cascadeExpansion', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/cascadeExpansion')>()), requestExpand }));

import { CascadeExpansionDialog } from './CascadeExpansionDialog';

const vaultPapers = [
  { id: 'v1', title: 'Attention Is All You Need', abstract: 'transformer attention', year: 2017, created_at: '2026-01-01' },
  { id: 'v2', title: 'BERT', abstract: 'transformer pretraining', year: 2019, created_at: '2026-01-02' },
];
const cand = (n: number, links: Candidate['links'], extra: Partial<Candidate> = {}): Candidate => ({
  paper: { title: `Found paper ${n}`, authors: ['Ada', 'Bo'], year: 2020, venue: 'NeurIPS', doi: `10.1/${n}`, abstract: 'transformer attention', ids: {}, citation_count: n },
  links, similarity: 0.5, in_vault: null, ...extra,
});
const meta = (source: ExpandSource) => ({ source, seeds_used: 2, seeds_unresolved: [], provider: 'openalex', truncated: false, max_seeds: 50 });

type Resolver = { resolve: (v: unknown) => void; reject: (e: unknown) => void; body: { source: ExpandSource; seeds?: string[]; topic?: string }; signal?: AbortSignal };
let pending: Resolver[] = [];
beforeEach(() => {
  pending = [];
  requestExpand.mockReset();
  requestExpand.mockImplementation((_vault: string, body: Resolver['body'], signal?: AbortSignal) => new Promise((resolve, reject) => { pending.push({ resolve, reject, body, signal }); }));
});
const answer = async (source: ExpandSource, candidates: Candidate[]) => {
  // the newest unanswered request for this source (a new round cancels the old one's)
  const p = [...pending].reverse().find((x) => x.body.source === source && !(x as { done?: boolean }).done)!;
  (p as { done?: boolean }).done = true;
  await act(async () => { p.resolve({ candidates, meta: meta(source) }); });
};

function renderDialog(over: Partial<Parameters<typeof CascadeExpansionDialog>[0]> = {}) {
  const onAddPaper = vi.fn().mockResolvedValue({ id: 'new-1' });
  const onOpenChange = vi.fn();
  const utils = render(
    <CascadeExpansionDialog open onOpenChange={onOpenChange} vaultId="vault" vaultName="transformers" vaultPapers={vaultPapers} relations={[]} initialSelection={[]} onAddPaper={onAddPaper} {...over} />,
  );
  return { ...utils, onAddPaper, onOpenChange };
}

describe('CascadeExpansionDialog', () => {
  it('round 1 sends three sources in parallel and shows each as it arrives', async () => {
    renderDialog();
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    expect(pending.map((p) => p.body.source).sort()).toEqual(['citing', 'references', 'similar']);
    expect(pending.every((p) => JSON.stringify(p.body.seeds?.sort()) === '["v1","v2"]')).toBe(true);
    await answer('similar', [cand(1, [{ seed_id: 'v1', how: 'similar' }])]);
    expect(screen.getByText('Found paper 1')).toBeInTheDocument();
    expect(screen.getByTestId('source-similar')).toHaveTextContent('✓');
    expect(screen.getByTestId('source-citing')).not.toHaveTextContent('✓');
  });

  it('one failed source keeps the others, and retry re-sends only it', async () => {
    renderDialog();
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    await answer('references', [cand(2, [{ seed_id: 'v1', how: 'cited_by' }])]);
    await act(async () => { pending.find((p) => p.body.source === 'citing')!.reject(Object.assign(new Error('OpenAlex rate limit reached'), { code: 'openalex_rate_limited' })); });
    expect(screen.getByText('Found paper 2')).toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId('source-citing')).getByRole('button', { name: /retry/ }));
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(4));
    expect(requestExpand.mock.calls[3][1].source).toBe('citing');
  });

  it('pills say how a paper was found; adding saves cites and cited-by links to the vault papers', async () => {
    const { onAddPaper } = renderDialog();
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    await answer('citing', [cand(3, [{ seed_id: 'v1', how: 'cites' }, { seed_id: 'v2', how: 'cites' }])]);
    await answer('references', [cand(3, [{ seed_id: 'v2', how: 'cited_by' }])]);
    const card = screen.getByTestId('cascade-card-10.1/3');
    expect(card).toHaveTextContent('cites 2 of yours');
    expect(card).toHaveTextContent('cited by BERT');
    expect(card).toHaveTextContent('from your vault');
    fireEvent.click(within(card).getByRole('button', { name: /add/ }));
    await waitFor(() => expect(onAddPaper).toHaveBeenCalled());
    expect(onAddPaper.mock.calls[0][1]).toEqual({ cites: ['v1', 'v2'], citedBy: ['v2'] });
    expect(onAddPaper.mock.calls[0][0]).toMatchObject({ title: 'Found paper 3', doi: '10.1/3', year: 2020, journal: 'NeurIPS' });
    expect(await within(card).findByText(/added/)).toBeInTheDocument();
  });

  it('a paper already in the vault can\'t be added, and new only hides it', async () => {
    renderDialog();
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    await answer('similar', [cand(4, [], { in_vault: 'v1' }), cand(5, [])]);
    const card = screen.getByTestId('cascade-card-10.1/4');
    expect(card).toHaveTextContent('in vault');
    expect(within(card).getByRole('button', { name: /in vault/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'new only' }));
    expect(screen.queryByTestId('cascade-card-10.1/4')).toBeNull();
    expect(screen.getByTestId('cascade-card-10.1/5')).toBeInTheDocument();
  });

  it('round 2 needs added picks, runs from them, and its cards say which round-1 paper they came from', async () => {
    const { onAddPaper } = renderDialog();
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    const expand = screen.getByRole('button', { name: /expand from/ });
    expect(expand).toBeDisabled();
    expect(screen.getByText(/add papers to expand from them/)).toBeInTheDocument();
    await answer('similar', [cand(6, [{ seed_id: 'v1', how: 'similar' }])]);
    onAddPaper.mockResolvedValueOnce({ id: 'added-6' });
    fireEvent.click(within(screen.getByTestId('cascade-card-10.1/6')).getByRole('button', { name: /add/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /expand from the 1 you added/ })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /expand from the 1 you added/ }));
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(6));
    expect(requestExpand.mock.calls[5][1].seeds).toEqual(['added-6']);
    await answer('references', [cand(7, [{ seed_id: 'added-6', how: 'cited_by' }])]);
    const card = screen.getByTestId('cascade-card-10.1/7');
    fireEvent.click(within(card).getByRole('button', { name: /from round 1 · Found paper 6/ }));
    expect(screen.getByRole('tab', { name: /round 1/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('the seed picker stops at the cap with the reason', async () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, title: `Paper ${i}`, abstract: null, year: 2000 + (i % 20), created_at: `2026-01-${String((i % 28) + 1).padStart(2, '0')}` }));
    renderDialog({ vaultPapers: many });
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    expect(pending[0].body.seeds).toHaveLength(50);
    expect(screen.getByText('50 of 60 selected')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'change' }));
    const unticked = screen.getAllByRole('checkbox').filter((c) => c.getAttribute('aria-checked') === 'false');
    expect(unticked.length).toBe(10);
    expect(unticked.every((c) => c.hasAttribute('disabled'))).toBe(true);
    expect(screen.getByText('// max 50 per round (provider limits). expand again from your picks for more.')).toBeInTheDocument();
  });

  it('an empty vault starts with a topic search', async () => {
    renderDialog({ vaultPapers: [] });
    expect(requestExpand).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox', { name: /topic/ }), { target: { value: 'graph drawing' } });
    fireEvent.click(screen.getByRole('button', { name: /search/ }));
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(1));
    expect(requestExpand.mock.calls[0][1]).toEqual({ source: 'similar', topic: 'graph drawing' });
  });

  it('closing aborts in-flight sources', async () => {
    const { rerender } = renderDialog();
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    rerender(<CascadeExpansionDialog open={false} onOpenChange={vi.fn()} vaultId="vault" vaultName="transformers" vaultPapers={vaultPapers} relations={[]} initialSelection={[]} onAddPaper={vi.fn()} />);
    expect(pending.every((p) => p.signal?.aborted)).toBe(true);
  });
  it('smart collections: seeds from the collection\'s papers, adds to the target vault', async () => {
    const seedPapers = [{ id: 'c1', title: 'Collection paper', abstract: null, year: 2020, created_at: null }];
    renderDialog({ seedPapers });
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    expect(pending[0].body.seeds).toEqual(['c1']);
  });
});
