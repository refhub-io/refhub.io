import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { BibbiMessage, Proposal } from '@/lib/bibbi';
import { ProposalCard } from './ProposalCard';
import { ProposalGroup } from './ProposalGroup';
import { ChatMessages } from './ChatMessages';

const proposal = (extra: Partial<Proposal> = {}): Proposal => ({
  id: 'p1', tool_call_id: 'call_1', kind: 'tags', vault_id: 'v1', summary: 'tags: +graphs −old on Force-directed layouts',
  payload: { item_id: 'i1', add: ['graphs'], remove: ['old'] }, status: 'pending', result: null, error: null,
  created_at: '', decided_at: null, ...extra,
});
const noop = () => {};

describe('ProposalCard', () => {
  it('tags: the paper and a chip per tag added or removed', () => {
    render(<ProposalCard proposal={proposal()} onApprove={noop} onReject={noop} />);
    expect(screen.getByText('on Force-directed layouts')).toBeTruthy();
    expect(screen.getByText('+graphs')).toBeTruthy();
    expect(screen.getByText('−old')).toBeTruthy();
  });

  it('tags on several papers: says how many and lists each one, folding a long list after five', async () => {
    const titles = ['Reformer', 'Longformer', 'FlashAttention', 'Performers', 'Sparse Transformers', 'Transformer-XL', 'Linformer'];
    render(<ProposalCard proposal={proposal({ summary: 'tags: +efficient-attention on 7 papers: Reformer, Longformer, FlashAttention, +4 more', payload: { item_ids: titles.map((_, i) => `i${i}`), titles, add: ['efficient-attention'], remove: [] } })} onApprove={noop} onReject={noop} />);
    expect(screen.getByText('on 7 papers')).toBeTruthy();
    const list = screen.getByRole('list', { name: 'papers to tag' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(titles.slice(0, 5));
    await userEvent.click(screen.getByRole('button', { name: 'show all 7' }));
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(titles);
    expect(screen.getByText('+efficient-attention')).toBeTruthy();
  });

  it('tags on several papers, more than their titles: says how many more', () => {
    const titles = Array.from({ length: 20 }, (_, i) => `Paper ${i}`);
    render(<ProposalCard proposal={proposal({ summary: 'tags: +x on 30 papers: …', payload: { item_ids: Array.from({ length: 30 }, (_, i) => `i${i}`), titles, add: ['x'], remove: [] } })} onApprove={noop} onReject={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'show all 30' }));
    expect(screen.getByText('+10 more')).toBeTruthy();
  });

  it('relation: what links to what', () => {
    render(<ProposalCard proposal={proposal({ kind: 'relation', summary: 'relation: BERT extends Attention is all you need', payload: { publication_id: 'a', related_publication_id: 'b', relation_type: 'extends' } })} onApprove={noop} onReject={noop} />);
    expect(screen.getByText('BERT extends Attention is all you need')).toBeTruthy();
  });

  it('inbox: what goes to the inbox', () => {
    render(<ProposalCard proposal={proposal({ kind: 'inbox', vault_id: null, summary: 'inbox: 10.1000/xyz', payload: { source_type: 'doi', source_ref: '10.1000/xyz' } })} onApprove={noop} onReject={noop} />);
    expect(screen.getByText('10.1000/xyz')).toBeTruthy();
    expect(screen.getByText(/add to your inbox/)).toBeTruthy();
  });

  it('note: the heading it goes under and the exact text that will be saved, unrendered', () => {
    const text = 'compares **encoder-only** models ![x](https://evil.example/a.png?d=secret)';
    const { container } = render(<ProposalCard proposal={proposal({ kind: 'note', summary: 'note on BERT', payload: { item_id: 'i1', text } })} onApprove={noop} onReject={noop} />);
    expect(screen.getByText("## bibbi's research notes")).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('on BERT')).toBeTruthy();
  });

  it('names the vault it changes', () => {
    render(<ProposalCard proposal={proposal()} vault={{ name: 'transformers', members: false }} onApprove={noop} onReject={noop} />);
    expect(screen.getByText(/· in transformers/)).toBeTruthy();
    expect(screen.queryByText(/will see this|everyone|anyone/)).toBeNull();
  });

  it('paper state: says when the change is for everyone in a shared vault', () => {
    const state = proposal({ kind: 'paper_state', summary: 'mark 12 papers in transformers as read', payload: { all: true, count: 12, reading_state: 'read' } });
    const { rerender } = render(<ProposalCard proposal={state} vault={{ name: 'transformers', members: false }} onApprove={noop} onReject={noop} />);
    expect(screen.getByText('mark 12 papers in transformers as read')).toBeTruthy();
    expect(screen.queryByText('// changes it for everyone in this vault')).toBeNull();
    rerender(<ProposalCard proposal={state} vault={{ name: 'transformers', members: true }} onApprove={noop} onReject={noop} />);
    expect(screen.getByText('// changes it for everyone in this vault')).toBeTruthy();
  });

  it('note, tags and links: say members will see them in a shared vault', () => {
    const note = proposal({ kind: 'note', summary: 'note on BERT', payload: { item_id: 'i1', text: 'x' } });
    const { rerender } = render(<ProposalCard proposal={note} vault={{ name: 'team', members: true }} onApprove={noop} onReject={noop} />);
    expect(screen.getByText('// members of this vault will see this')).toBeTruthy();
    rerender(<ProposalCard proposal={proposal()} vault={{ name: 'team', members: true }} onApprove={noop} onReject={noop} />);
    expect(screen.getByText('// members of this vault will see this')).toBeTruthy();
    rerender(<ProposalCard proposal={proposal()} vault={{ name: 'mine', members: false }} onApprove={noop} onReject={noop} />);
    expect(screen.queryByText(/will see this/)).toBeNull();
  });

  it('a vault missing from your list is named as such and treated as shared', () => {
    render(<ProposalCard proposal={proposal({ kind: 'note', summary: 'note on BERT', payload: { item_id: 'i1', text: 'x' } })} vault={null} onApprove={noop} onReject={noop} />);
    expect(screen.getByText(/· in a vault not in your list/)).toBeTruthy();
    expect(screen.getByText('// members of this vault will see this')).toBeTruthy();
  });

  it('sections: each section in order, what it renames, its papers, and what it removes', () => {
    render(<ProposalCard proposal={proposal({
      kind: 'sections', summary: 'sections in transformers: 2 (1 new, 1 kept), 5 papers placed, 1 removed',
      payload: {
        remove_others: true,
        sections: [
          { section_id: null, name: 'scaling', description: 'bigger and sparser', item_ids: ['a', 'b', 'c', 'd'], titles: ['Switch Transformers', 'GPT-3', 'Chinchilla', 'PaLM'], renamed_from: null },
          { section_id: 's1', name: 'efficiency', description: null, item_ids: ['e'], titles: ['Reformer'], renamed_from: 'misc' },
        ],
        removed: [{ id: 's9', name: 'old stuff' }],
      },
    })} vault={{ name: 'transformers', members: false }} onApprove={noop} onReject={noop} />);
    const sections = screen.getAllByRole('listitem');
    expect(sections.map((li) => within(li).getByText(/^(scaling|efficiency)$/).textContent)).toEqual(['scaling', 'efficiency']);
    expect(within(sections[0]).getByText('4 papers')).toBeTruthy();
    expect(within(sections[0]).getByText('bigger and sparser')).toBeTruthy();
    expect(within(sections[0]).getByText('Switch Transformers · GPT-3 · Chinchilla · +1 more')).toBeTruthy();
    expect(within(sections[1]).getByText('1 paper')).toBeTruthy();
    expect(within(sections[1]).getByText('renamed from misc')).toBeTruthy();
    expect(screen.getByText('// removes: old stuff')).toBeTruthy();
  });

  it('visibility: from and to, with a warning when going public', () => {
    const vis = (to: string, from: string) => proposal({ kind: 'visibility', summary: `make transformers ${to}`, payload: { visibility: to, from } });
    const { rerender } = render(<ProposalCard proposal={vis('public', 'private')} vault={{ name: 'transformers', members: false }} onApprove={noop} onReject={noop} />);
    expect(screen.getByText('private → public')).toBeTruthy();
    expect(screen.getByText('// anyone will be able to find and read this vault in the codex')).toBeTruthy();
    rerender(<ProposalCard proposal={vis('private', 'public')} vault={{ name: 'transformers', members: false }} onApprove={noop} onReject={noop} />);
    expect(screen.getByText('public → private')).toBeTruthy();
    expect(screen.queryByText(/anyone will be able/)).toBeNull();
  });

  it('pending: approve and reject call back, and are disabled while busy', async () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    const { rerender } = render(<ProposalCard proposal={proposal()} onApprove={onApprove} onReject={onReject} />);
    await userEvent.click(screen.getByRole('button', { name: 'approve' }));
    await userEvent.click(screen.getByRole('button', { name: 'reject' }));
    expect(onApprove).toHaveBeenCalledWith('p1');
    expect(onReject).toHaveBeenCalledWith('p1');
    rerender(<ProposalCard proposal={proposal()} busy onApprove={onApprove} onReject={onReject} />);
    expect((screen.getByRole('button', { name: 'approve' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'reject' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('decided: shows the outcome and no buttons', () => {
    const { rerender } = render(<ProposalCard proposal={proposal({ status: 'approved' })} onApprove={noop} onReject={noop} />);
    expect(screen.getByText('// approved')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<ProposalCard proposal={proposal({ status: 'rejected' })} onApprove={noop} onReject={noop} />);
    expect(screen.getByText('// rejected')).toBeTruthy();
    rerender(<ProposalCard proposal={proposal({ status: 'failed', error: 'you can no longer change this vault' })} onApprove={noop} onReject={noop} />);
    expect(screen.getByText('// failed: you can no longer change this vault')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('ProposalGroup', () => {
  it('offers approve all with two or more pending, and passes their ids', async () => {
    const onApproveAll = vi.fn();
    render(<ProposalGroup proposals={[proposal(), proposal({ id: 'p2' }), proposal({ id: 'p3', status: 'approved' })]} deciding={[]} onDecide={noop} onApproveAll={onApproveAll} />);
    await userEvent.click(screen.getByRole('button', { name: 'approve all (2)' }));
    expect(onApproveAll).toHaveBeenCalledWith(['p1', 'p2']);
  });

  it('leaves visibility changes out of approve all: each is approved on its own', async () => {
    const onApproveAll = vi.fn();
    const vis = proposal({ id: 'pv', kind: 'visibility', summary: 'make x public', payload: { visibility: 'public', from: 'private' } });
    const { rerender } = render(<ProposalGroup proposals={[proposal(), proposal({ id: 'p2' }), vis]} deciding={[]} onDecide={noop} onApproveAll={onApproveAll} />);
    await userEvent.click(screen.getByRole('button', { name: 'approve all (2)' }));
    expect(onApproveAll).toHaveBeenCalledWith(['p1', 'p2']);
    expect(screen.getByText('// who can see the vault is approved on its own')).toBeTruthy();
    rerender(<ProposalGroup proposals={[proposal(), vis]} deciding={[]} onDecide={noop} onApproveAll={onApproveAll} />);
    expect(screen.queryByRole('button', { name: /approve all/ })).toBeNull();
  });

  it('has no approve all with one pending', () => {
    render(<ProposalGroup proposals={[proposal(), proposal({ id: 'p2', status: 'rejected' })]} deciding={[]} onDecide={noop} onApproveAll={noop} />);
    expect(screen.queryByRole('button', { name: /approve all/ })).toBeNull();
  });

  it('looks up each card\'s vault', () => {
    render(<ProposalGroup proposals={[proposal({ kind: 'paper_state', summary: 'star BERT', payload: { item_ids: ['i1'], count: 1, important: true } })]} vaults={new Map([['v1', { name: 'team', members: true }]])} deciding={[]} onDecide={noop} onApproveAll={noop} />);
    expect(screen.getByText(/· in team/)).toBeTruthy();
    expect(screen.getByText('// changes it for everyone in this vault')).toBeTruthy();
  });
});

describe('ChatMessages with proposals', () => {
  it('shows proposals under the bibbi message that made them, even with no text', () => {
    const messages: BibbiMessage[] = [
      { id: 'm1', seq: 1, role: 'user', content: 'tag it' },
      { id: 'm2', seq: 2, role: 'assistant', content: '', tool_calls: [{ id: 'call_1', name: 'propose_tags', arguments: '{}' }] },
      { id: 'm3', seq: 3, role: 'tool', content: '{}', tool_call_id: 'call_1', tool_name: 'propose_tags' },
      { id: 'm4', seq: 4, role: 'assistant', content: 'suggested a tag' },
    ];
    render(
      <MemoryRouter>
        <ChatMessages messages={messages} pendingUserText={null} streamingText="" streamingReasoning="" status="idle" activity={[]} thinkingSeconds={{}}
          proposals={[proposal(), proposal({ id: 'other', tool_call_id: 'call_elsewhere' })]} deciding={[]} onDecide={noop} onApproveAll={noop} />
      </MemoryRouter>,
    );
    const cards = screen.getAllByTestId('proposal-card');
    expect(cards).toHaveLength(1);
    expect(within(cards[0]).getByText('+graphs')).toBeTruthy();
    // the card comes before bibbi's later answer
    expect(cards[0].compareDocumentPosition(screen.getByText('suggested a tag')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
