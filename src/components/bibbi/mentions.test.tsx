// Mentioning papers with @ in the bibbi chat (refhub-io/refhub.io#447, bibbi reads PDFs).
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mentions = vi.hoisted(() => ({ results: [] as unknown[], lastQuery: undefined as string | null | undefined }));
vi.mock('@/hooks/usePaperMentions', () => ({
  usePaperMentions: (query: string | null) => { mentions.lastQuery = query; return { results: query === null ? [] : mentions.results, loading: false }; },
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({ select: () => ({ in: async () => ({ data: [{ id: 'p1', title: 'FlashAttention', vault_id: 'v1', authors: ['Tri Dao'], year: 2022, journal: null, booktitle: null, doi: null, abstract: null }], error: null }) }) }) } }));

import { ChatComposer } from './ChatComposer';
import { ChatMessages } from './ChatMessages';
import { ChatSwitcher } from './ChatSwitcher';

const PAPERS = [
  { id: 'p1', title: 'FlashAttention: Fast and Memory-Efficient Exact Attention', year: 2022, vaultId: 'v1', vaultName: 'transformers' },
  { id: 'p2', title: 'Flash graphs', year: 2020, vaultId: 'v2', vaultName: 'graphs' },
];
const scope = { scopeVaultId: 'v1', vaults: [{ id: 'v1', name: 'transformers' }, { id: 'v2', name: 'graphs' }] };
const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value, selectionStart: value.length, selectionEnd: value.length } });

beforeEach(() => { mentions.results = PAPERS; mentions.lastQuery = undefined; });

describe('ChatComposer @ mentions', () => {
  it('opens a list of matching papers when you type @, with title, year and vault', () => {
    render(<ChatComposer busy={false} onSend={() => {}} onStop={() => {}} mentionScope={scope} />);
    type(screen.getByLabelText('message bibbi'), 'what is the future work in @flash');
    expect(mentions.lastQuery).toBe('flash');
    const list = screen.getByRole('listbox', { name: 'papers to mention' });
    const options = within(list).getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent('FlashAttention');
    expect(options[0]).toHaveTextContent('2022');
    expect(options[0]).toHaveTextContent('transformers');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    // The highlighted option's year and vault stay readable on its highlight.
    expect(within(options[0]).getByText(/2022/).className).not.toContain('text-muted-foreground');
  });

  it('picks with the arrow keys and Enter, puts the paper in the text and as a chip, and sends its [[item:<id>]]', () => {
    const onSend = vi.fn();
    render(<ChatComposer busy={false} onSend={onSend} onStop={() => {}} mentionScope={scope} />);
    const box = screen.getByLabelText('message bibbi') as HTMLTextAreaElement;
    type(box, 'compare @fla');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
    expect(box.value).toBe('compare @[Flash graphs] ');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'remove mention Flash graphs' })).toBeInTheDocument();
    type(box, 'compare @[Flash graphs] with ');
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('compare [[item:p2]] with');
  });

  it('picks with a click or a tap too', () => {
    render(<ChatComposer busy={false} onSend={() => {}} onStop={() => {}} mentionScope={scope} />);
    const box = screen.getByLabelText('message bibbi') as HTMLTextAreaElement;
    type(box, '@flash');
    fireEvent.mouseDown(screen.getAllByRole('option')[0]);
    expect(box.value).toBe('@[FlashAttention: Fast and Memory-Efficient Exact Attention] ');
  });

  it('closes the list on Escape without stopping bibbi, and says when nothing matches', () => {
    const onStop = vi.fn();
    const { rerender } = render(<ChatComposer busy onSend={() => {}} onStop={onStop} mentionScope={scope} />);
    const box = screen.getByLabelText('message bibbi');
    type(box, '@flash');
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onStop).not.toHaveBeenCalled();
    mentions.results = [];
    rerender(<ChatComposer busy={false} onSend={() => {}} onStop={onStop} mentionScope={scope} />);
    type(box, '@zzz');
    expect(screen.getByText('// no papers match')).toBeInTheDocument();
  });

  it('after Escape, typing on keeps the list closed (a literal @handle)', () => {
    render(<ChatComposer busy={false} onSend={() => {}} onStop={() => {}} mentionScope={scope} />);
    const box = screen.getByLabelText('message bibbi');
    type(box, 'ping @fla');
    fireEvent.keyDown(box, { key: 'Escape' });
    type(box, 'ping @flash_user');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('removing a chip takes the mention out of the text', () => {
    render(<ChatComposer busy={false} onSend={() => {}} onStop={() => {}} mentionScope={scope} />);
    const box = screen.getByLabelText('message bibbi') as HTMLTextAreaElement;
    type(box, '@fla');
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: /^remove mention FlashAttention/ }));
    expect(box.value).toBe('');
  });

  it('offers no list without mentionScope (no vaults bibbi may use)', () => {
    render(<ChatComposer busy={false} onSend={() => {}} onStop={() => {}} />);
    type(screen.getByLabelText('message bibbi'), '@flash');
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});

describe('a mention in your own message', () => {
  it('shows as a paper chip with its title, looked up like a citation, not as its marker', async () => {
    render(
      <MemoryRouter>
        <ChatMessages
          messages={[{ id: 'm1', seq: 1, role: 'user', content: 'future work in [[item:p1]]?', reasoning: null, tool_calls: null, tool_call_id: null, tool_name: null, created_at: '' }]}
          status="idle" streamingText="" streamingReasoning="" streamingMessageId={null} pendingUserText={null} activity={[]} thinkingSeconds={{}}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/\[\[item:/)).toBeNull();
    expect(screen.getByText(/future work in/)).toBeInTheDocument();
    const chip = await screen.findByRole('button', { name: /FlashAttention/ });
    // Readable on the purple bubble: light text, not the purple chip colours.
    expect(chip.className).toContain('text-primary-foreground');
    expect(chip.className).not.toMatch(/(^| )text-primary( |$)/);
  });
});

describe('a chat title with a mention marker (chats named before the API named mentions)', () => {
  it('shows @paper instead of the marker', () => {
    render(
      <MemoryRouter>
        <ChatSwitcher conversations={[{ id: 'c1', title: 'future work in [[item:p1]]?', vault_id: null, created_at: '', last_message_at: '', expires_at: new Date(Date.now() + 86400000).toISOString() }]} activeId="c1" vaults={[]} onDelete={() => {}} onExport={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: /future work in @paper\?/ })).toBeInTheDocument();
    expect(screen.queryByText(/\[\[item:/)).toBeNull();
  });
});
