import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Candidate, ExpandSource } from '@/lib/cascadeExpansion';

const requestExpand = vi.hoisted(() => vi.fn());
const requestSimilarity = vi.hoisted(() => vi.fn());
vi.mock('@/lib/cascadeExpansion', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/cascadeExpansion')>()), requestExpand, requestSimilarity }));

const fetchProviderKeys = vi.hoisted(() => vi.fn());
vi.mock('@/lib/providerKeys', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/providerKeys')>()), fetchProviderKeys }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user-1' }, session: { access_token: 'tok' } }) }));
const noKeys = { available: true, keys: { semantic_scholar: null, openalex: null, openai: null, mistral: null, deepseek: null, gemini: null, custom: null } };
import { CascadeExpansionDialog, EXPAND_DIALOG_FRAME } from './CascadeExpansionDialog';
import { readFileSync } from 'node:fs';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const vaultPapers = [
  { id: 'v1', title: 'Attention Is All You Need', abstract: 'transformer attention', year: 2017, created_at: '2026-01-01' },
  { id: 'v2', title: 'BERT', abstract: 'transformer pretraining', year: 2019, created_at: '2026-01-02' },
];
const cand = (n: number, links: Candidate['links'], extra: Partial<Candidate> = {}): Candidate => ({
  paper: { title: `Found paper ${n}`, authors: ['Ada', 'Bo'], year: 2020, venue: 'NeurIPS', doi: `10.1/${n}`, abstract: 'transformer attention', ids: {}, citation_count: n },
  links, in_vault: null, ...extra,
});
const meta = (source: ExpandSource) => ({ source, seeds_used: 2, seeds_unresolved: [], provider: 'openalex', truncated: false, max_seeds: 50 });

type Resolver = { resolve: (v: unknown) => void; reject: (e: unknown) => void; body: { source: ExpandSource; seeds?: string[]; topic?: string }; signal?: AbortSignal };
let pending: Resolver[] = [];
let similarityCalls: { args: unknown[]; resolve: (v: Map<string, number | null>) => void; reject: (e: unknown) => void }[] = [];
beforeEach(() => {
  localStorage.clear();
  fetchProviderKeys.mockReset();
  fetchProviderKeys.mockResolvedValue(noKeys);
  pending = [];
  similarityCalls = [];
  requestSimilarity.mockReset();
  requestSimilarity.mockImplementation((...args: unknown[]) => new Promise((resolve, reject) => { similarityCalls.push({ args, resolve, reject }); }));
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
    { wrapper: MemoryRouter },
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

  // While a round loads: skeleton cards in the card's shape, like the vault list.
  it('skeleton cards while a round has nothing to show yet', async () => {
    renderDialog();
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    expect(screen.getByTestId('cascade-skeleton')).toHaveAttribute('aria-busy', 'true');
    await answer('similar', [cand(1, [{ seed_id: 'v1', how: 'similar' }])]);
    expect(screen.queryByTestId('cascade-skeleton')).toBeNull();
  });

  const allThree = async () => {
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    await answer('similar', [cand(1, [{ seed_id: 'v1', how: 'similar' }])]);
    await answer('references', [cand(2, [{ seed_id: 'v1', how: 'cited_by' }, { seed_id: 'v2', how: 'cited_by' }])]);
    expect(requestSimilarity).not.toHaveBeenCalled();
    await answer('citing', [cand(3, [{ seed_id: 'v2', how: 'cites' }])]);
  };
  const cardOrder = () => screen.getAllByTestId(/^cascade-card-/).map((el) => el.dataset.testid);

  it('similarity: one call once every source is in; a shimmer until it answers; the order stays put', async () => {
    renderDialog();
    await allThree();
    await waitFor(() => expect(requestSimilarity).toHaveBeenCalledTimes(1));
    const [vaultId, seeds, { keys, papers }] = similarityCalls[0].args as [string, string[], { keys: string[]; papers: unknown[] }];
    expect(vaultId).toBe('vault');
    expect([...seeds].sort()).toEqual(['v1', 'v2']);
    expect(keys.sort()).toEqual(['10.1/1', '10.1/2', '10.1/3']);
    expect(papers).toHaveLength(3);
    expect(screen.getByTestId('cascade-sim-10.1/1')).toHaveAttribute('data-state', 'loading');
    const before = cardOrder();
    await act(async () => { similarityCalls[0].resolve(new Map([['10.1/1', 0.91], ['10.1/2', 0.12], ['10.1/3', null]])); });
    expect(screen.getByTestId('cascade-sim-10.1/1')).toHaveTextContent('0.91');
    expect(screen.getByTestId('cascade-sim-10.1/3')).toHaveTextContent('—');
    expect(screen.getByTestId('cascade-sim-10.1/3')).toHaveAttribute('title', 'no similarity data');
    expect(cardOrder()).toEqual(before);
  });

  it('most similar sorts once the scores are in, not before', async () => {
    renderDialog();
    await allThree();
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'sort' }));
    expect(await screen.findByRole('option', { name: 'sort: most similar' })).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Escape}');
    await act(async () => { similarityCalls[0].resolve(new Map([['10.1/1', 0.2], ['10.1/2', 0.1], ['10.1/3', 0.9]])); });
    await user.click(screen.getByRole('combobox', { name: 'sort' }));
    await user.click(await screen.findByRole('option', { name: 'sort: most similar' }));
    expect(cardOrder()[0]).toBe('cascade-card-10.1/3');
  });

  it('a failed similarity call leaves the cards, with no score', async () => {
    renderDialog();
    await allThree();
    await act(async () => { similarityCalls[0].reject(new Error('rate limited')); });
    expect(screen.getByTestId('cascade-sim-10.1/1')).toHaveTextContent('—');
    expect(screen.getByText('Found paper 1')).toBeInTheDocument();
  });

  it('a topic round has no seeds, so no similarity call', async () => {
    renderDialog({ vaultPapers: [] });
    fireEvent.change(screen.getByRole('textbox', { name: /topic/ }), { target: { value: 'graph drawing' } });
    fireEvent.click(screen.getByRole('button', { name: /search/ }));
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(1));
    await answer('similar', [cand(1, [])]);
    expect(requestSimilarity).not.toHaveBeenCalled();
    expect(screen.getByTestId('cascade-sim-10.1/1')).toHaveTextContent('—');
  });

  // Nothing moves once drawn: the window has its final size while skeletons show, and the loader
  // in front of it (the whole vault loading) has the same frame.
  it('the window has a fixed height from sm up, and its loader the same frame', () => {
    expect(EXPAND_DIALOG_FRAME).toMatch(/sm:h-\[85vh\]/);
    expect(EXPAND_DIALOG_FRAME).not.toMatch(/sm:h-auto/);
    const vault = readFileSync('src/pages/VaultDetail.tsx', 'utf8');
    expect(vault).toMatch(/title="expand vault"[\s\S]*?className=\{EXPAND_DIALOG_FRAME\}/);
  });

  it('on phones the footer is the round-2 button alone, full width; the hint from sm up', async () => {
    renderDialog();
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    expect(screen.getByText('// add papers to expand from them').className).toMatch(/(^| )hidden( |$)/);
    expect(screen.getByText('// add papers to expand from them').className).toMatch(/sm:inline/);
    expect(screen.getByRole('button', { name: /round 2/ }).className).toMatch(/(^| )w-full( |$)/);
    expect(screen.getByRole('button', { name: /round 2/ }).className).toMatch(/sm:w-auto/);
  });

  // Calm colours: pills and source chips are neutral; colour only for a failed source and the
  // clickable round-1 origin. The tabs and the sort are the app's own.
  it('pills and source chips are neutral; tabs and sort look like the rest of the app', async () => {
    renderDialog();
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    await answer('citing', [cand(3, [{ seed_id: 'v1', how: 'cites' }], { in_vault: 'v1' })]);
    await answer('similar', [cand(4, [{ seed_id: 'v1', how: 'similar' }])]);
    const colourful = /violet|emerald|amber/;
    expect(screen.getByTestId('cascade-card-10.1/3').innerHTML).not.toMatch(colourful);
    expect(screen.getByTestId('cascade-card-10.1/4').innerHTML).not.toMatch(colourful);
    for (const src of ['similar', 'references', 'citing']) expect(screen.getByTestId(`source-${src}`).className).not.toMatch(colourful);
    expect(screen.getByRole('tablist').className).toMatch(/grid w-full grid-cols-2 font-mono/);
    expect(screen.getByRole('combobox', { name: 'sort' }).className).toMatch(/rounded-full/);
  });

  // Phones: one row each for source chips and filters (filters scroll sideways), the sort as an
  // icon, and no "from your vault" on every round-1 card (the round-2 origin stays: it's a link).
  it('on phones the rows don\'t wrap, the sort is an icon, and round-1 cards drop their origin', async () => {
    renderDialog();
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    await answer('similar', [cand(1, [{ seed_id: 'v1', how: 'similar' }])]);
    expect(screen.getByTestId('cascade-sources').className).toMatch(/flex-nowrap/);
    expect(screen.getByTestId('cascade-filters').className).toMatch(/overflow-x-auto/);
    expect(screen.getByTestId('cascade-filters').className).toMatch(/flex-nowrap/);
    expect(screen.getByTestId('cascade-sort-label').className).toMatch(/hidden sm:inline/);
    expect(screen.getByText('from your vault').className).toMatch(/(^| )hidden( |$)/);
    expect(screen.getByText('from your vault').className).toMatch(/sm:inline/);
  });

  // One score: similarity (embeddings), a primary bar; the word match ranks, unseen. No "similar" chip.
  it('each card shows one score, similarity, as a bar; the filters are all, new only, cites, cited by', async () => {
    renderDialog();
    await allThree();
    const card = screen.getByTestId('cascade-card-10.1/1');
    expect(within(card).queryByTestId('cascade-words-bar')).toBeNull();
    expect(card).not.toHaveTextContent(/words|0\.\d\d.*0\.\d\d/);
    expect(within(card).getByTestId('cascade-sim-10.1/1')).toHaveAttribute('data-state', 'loading');
    await act(async () => { similarityCalls[0].resolve(new Map([['10.1/1', 0.9]])); });
    const bar = within(card).getByTestId('cascade-similarity-bar');
    expect(bar.className).toMatch(/bg-primary/);
    expect(bar.style.width).toBe('90%');
    expect(screen.getByTestId('cascade-sim-10.1/1')).toHaveTextContent('similarity0.90');
    const chips = within(screen.getByTestId('cascade-filters')).getAllByRole('button').map((b) => b.textContent);
    expect(chips).toEqual(['all', 'new only', 'cites', 'cited by']);
  });

  it('papers you ticked are the seeds, and the dialog says how many of the vault it uses', async () => {
    renderDialog({ initialSelection: ['v2'] });
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    expect(pending.every((p) => JSON.stringify(p.body.seeds) === '["v2"]')).toBe(true);
    expect(screen.getByText('1 of 2 selected')).toBeInTheDocument();
  });

  // Long titles stay on one line in pills (the whole title in the tooltip); round 2 doesn't show
  // round 1's seed line.
  it('pills truncate long titles with the title as tooltip; round 2 hides round 1\'s seed line', async () => {
    const long = 'A Very Long Paper Title That Goes On And On About Speculative Decoding For Large Language Models';
    const { onAddPaper } = renderDialog({ initialSelection: ['v1'] });
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    expect(screen.getByText('1 of 2 selected')).toBeInTheDocument();
    await answer('similar', [cand(6, [{ seed_id: 'v1', how: 'similar' }], { paper: { ...cand(6, []).paper, title: long } })]);
    onAddPaper.mockResolvedValueOnce({ id: 'added-6' });
    fireEvent.click(within(screen.getByTestId('cascade-card-10.1/6')).getByRole('button', { name: /add/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /expand from the 1 you added/ })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /expand from the 1 you added/ }));
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(6));
    await answer('references', [cand(7, [{ seed_id: 'added-6', how: 'cited_by' }])]);
    expect(screen.queryByText('1 of 2 selected')).toBeNull();
    const card = screen.getByTestId('cascade-card-10.1/7');
    const pill = within(card).getByText(new RegExp(`cited by ${long}`));
    expect(pill.className).toMatch(/truncate/);
    expect(pill).toHaveAttribute('title', `cited by ${long}`);
    const origin = within(card).getByRole('button', { name: /from round 1/ });
    expect(origin.className).toMatch(/truncate/);
  });

  // The one Semantic Scholar call has its own chip: waiting while it retries, retry if it gave up.
  it('similarity has a chip: waiting while it retries, then done; a retry when it gave up', async () => {
    renderDialog();
    await allThree();
    await waitFor(() => expect(requestSimilarity).toHaveBeenCalledTimes(1));
    const chip = () => screen.getByTestId('source-similarity');
    expect(chip()).toHaveTextContent('similarity…');
    const { onWait } = similarityCalls[0].args[3] as { onWait: (ms: number) => void };
    await act(async () => { onWait(5000); });
    expect(chip()).toHaveTextContent('similarity · waiting…');
    expect(screen.getByTestId('cascade-sim-10.1/1')).toHaveAttribute('data-state', 'loading');
    await act(async () => { similarityCalls[0].reject(Object.assign(new Error('Semantic Scholar rate limit exceeded'), { status: 429 })); });
    expect(chip().className).toMatch(/destructive/);
    fireEvent.click(within(chip()).getByRole('button', { name: /retry/ }));
    await waitFor(() => expect(requestSimilarity).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('cascade-sim-10.1/1')).toHaveAttribute('data-state', 'loading');
    await act(async () => { similarityCalls[1].resolve(new Map([['10.1/1', 0.8]])); });
    expect(chip()).toHaveTextContent('similarity ✓');
    expect(screen.getByTestId('cascade-sim-10.1/1')).toHaveTextContent('0.80');
  });

  // Heavy use meets the shared provider limits: then, and only then, a tip to add your own key.
  it('a tip to add your own provider key shows when the shared limits bite, not before', async () => {
    renderDialog();
    await allThree();
    await waitFor(() => expect(requestSimilarity).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('cascade-key-tip')).toBeNull();
    const { onWait } = similarityCalls[0].args[3] as { onWait: (ms: number) => void };
    await act(async () => { onWait(5000); });
    const tip = screen.getByTestId('cascade-key-tip');
    expect(tip).toHaveTextContent(/your own semantic scholar or openalex key/);
    expect(within(tip).getByRole('link')).toHaveAttribute('href', '/profile-edit?tab=api-keys');
  });

  it('a source refused for the shared OpenAlex budget shows the tip too', async () => {
    renderDialog();
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    await act(async () => { pending.find((p) => p.body.source === 'citing')!.reject(Object.assign(new Error("Today's shared OpenAlex budget is used up"), { code: 'openalex_budget_exhausted', status: 429 })); });
    expect(screen.getByTestId('cascade-key-tip')).toBeInTheDocument();
  });

  // The point is regular users bringing their own key before the shared one runs out (not after).
  it('without a key of your own, the tip shows from your third expansion, quietly', async () => {
    localStorage.setItem('refhub_expand_count:user-1', '1');
    const first = renderDialog();
    await waitFor(() => expect(requestExpand).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(fetchProviderKeys).toHaveBeenCalledWith('tok'));
    expect(screen.queryByTestId('cascade-key-tip')).toBeNull();
    first.unmount();
    renderDialog();
    expect(await screen.findByTestId('cascade-key-tip')).toHaveTextContent(/expanding often\?/);
    expect(localStorage.getItem('refhub_expand_count:user-1')).toBe('3');
  });

  it('with a key of your own: never, not even when the limits bite', async () => {
    localStorage.setItem('refhub_expand_count:user-1', '9');
    fetchProviderKeys.mockResolvedValue({ ...noKeys, keys: { ...noKeys.keys, openalex: { hint: 'abcd', status: 'ok', lastError: null, lastUsedAt: null, updatedAt: null } } });
    renderDialog();
    await allThree();
    await waitFor(() => expect(requestSimilarity).toHaveBeenCalledTimes(1));
    const { onWait } = similarityCalls[0].args[3] as { onWait: (ms: number) => void };
    await act(async () => { onWait(5000); });
    expect(screen.queryByTestId('cascade-key-tip')).toBeNull();
  });

  it("don't show again sticks", async () => {
    localStorage.setItem('refhub_expand_count:user-1', '5');
    const first = renderDialog();
    fireEvent.click(within(await screen.findByTestId('cascade-key-tip')).getByRole('button', { name: /don't show again/ }));
    expect(screen.queryByTestId('cascade-key-tip')).toBeNull();
    first.unmount();
    renderDialog();
    await waitFor(() => expect(fetchProviderKeys).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('cascade-key-tip')).toBeNull();
  });
});
