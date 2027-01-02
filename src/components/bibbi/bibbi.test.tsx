import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ThinkingBlock } from './ThinkingBlock';
import { THINKING_WORDS } from './thinkingWords';
import { BibbiMarkdown } from './BibbiMarkdown';
import { BibbiSetupGuide } from './BibbiSetupGuide';
import { ChatComposer } from './ChatComposer';
import { ChatSwitcher } from './ChatSwitcher';
import { NewChatMenu } from './NewChatMenu';
import { ChatMessages } from './ChatMessages';
import { paperIndexFrom } from './paperIndex';
import type { BibbiMessage } from '@/lib/bibbi';

// The paper card loads tags; cited papers the tools don't cover are looked up. Neither reaches a server here.
vi.mock('@/integrations/supabase/client', () => {
  const rows = (table: string) => (table === 'publication_tags' ? [{ tags: { id: 't1', name: 'graphs', color: '#7c3aed', parent_id: null } }] : []);
  return {
    supabase: {
      from: (table: string) => {
        const query = { select: () => query, eq: () => Promise.resolve({ data: rows(table), error: null }), in: () => Promise.resolve({ data: rows(table), error: null }) };
        return query;
      },
    },
  };
});

const inRouter = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>);
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('thinking words', () => {
  it('are refhub\'s own lowercase present/past pairs, about twenty of them', () => {
    expect(THINKING_WORDS.length).toBeGreaterThanOrEqual(18);
    for (const [present, past] of THINKING_WORDS) {
      expect(present).toBe(present.toLowerCase());
      expect(past).toBe(past.toLowerCase());
    }
    expect(THINKING_WORDS.map(([p]) => p)).toEqual(expect.arrayContaining(['pondering', 'inking', 'tentacling']));
  });
});

describe('ThinkingBlock', () => {
  it('is collapsed under a reply, shows a past-tense word and the seconds, and opens on click', () => {
    render(<ThinkingBlock reasoning="first I looked at the abstracts" seedKey="m1" seconds={12} />);
    const toggle = screen.getByRole('button');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.textContent).toMatch(/^\/\/ [a-z -]+ • 12s/);
    expect(screen.queryByText('first I looked at the abstracts')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('first I looked at the abstracts')).toBeTruthy();
  });

  it('cycles present-tense words while thinking, unless the user prefers less motion', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
    const { rerender } = render(<ThinkingBlock reasoning="hm" seedKey="live" streaming />);
    const first = screen.getByRole('button').textContent;
    expect(first).toMatch(/^\/\/ [a-z -]+\.\.\./);
    act(() => { vi.advanceTimersByTime(2600); });
    expect(screen.getByRole('button').textContent).not.toBe(first);

    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener: () => {}, removeEventListener: () => {} }));
    rerender(<ThinkingBlock reasoning="hm" seedKey="still" streaming />);
    const calm = screen.getByRole('button').textContent;
    act(() => { vi.advanceTimersByTime(6000); });
    expect(screen.getByRole('button').textContent).toBe(calm);
  });

  it('leaves the seconds out when the thinking took under a second', () => {
    render(<ThinkingBlock reasoning="quick" seedKey="m2" seconds={0} />);
    expect(screen.getByRole('button').textContent).not.toMatch(/0s/);
  });

  it('shows nothing without reasoning', () => {
    const { container } = render(<ThinkingBlock reasoning="" seedKey="m" />);
    expect(container.textContent).toBe('');
  });
});

describe('BibbiMarkdown', () => {
  it('never loads an image from bibbi\'s text, and only links http(s) with safe rel', () => {
    inRouter(<BibbiMarkdown text={'see ![leak](https://evil.example/a.png?q=secret) and [site](https://ok.example) and [bad](javascript:alert(1))'} renderCitation={() => null} />);
    expect(document.querySelector('img')).toBeNull();
    const links = [...document.querySelectorAll('a')];
    const ok = links.find((a) => a.textContent === 'site')!;
    expect(ok.getAttribute('href')).toBe('https://ok.example/');
    expect(ok.getAttribute('rel')).toBe('noopener noreferrer nofollow');
    expect(links.find((a) => a.textContent === 'bad')).toBeUndefined();
  });

  it('never treats a link bibbi wrote itself as a citation, and never crashes on a malformed one', () => {
    const renderCitation = vi.fn(() => <span>cite</span>);
    expect(() => inRouter(<BibbiMarkdown text={'see [x](bibbi-item:abc?%E0%A4%A) and [y](bibbi-item:def)'} renderCitation={renderCitation} />)).not.toThrow();
    expect(renderCitation).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('x');
  });

  it('renders citations through the given renderer', () => {
    inRouter(<BibbiMarkdown text="maps win [[item:abc-1|p.4]]." renderCitation={(id, where) => <span data-testid="cite">{id}:{where}</span>} />);
    expect(screen.getByTestId('cite').textContent).toBe('abc-1:p.4');
  });
});

describe('BibbiSetupGuide', () => {
  it('bibbi at the laptop, on the rounded tile, described for screen readers', () => {
    inRouter(<BibbiSetupGuide rejectedProvider={null} />);
    const tile = document.querySelector('[data-bibbi-reaction]')!;
    expect(tile.getAttribute('data-bibbi-reaction')).toBe('focused-on-laptop');
    expect(tile.querySelector('img[src="/assets/bibbi/reactions/focused-on-laptop.webp"]')!.getAttribute('alt')).toMatch(/bibbi/);
  });

  it('explains the steps, links every provider\'s key page and the key settings', () => {
    inRouter(<BibbiSetupGuide rejectedProvider={null} />);
    expect(screen.getByText('// set_up_bibbi')).toBeTruthy();
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(expect.arrayContaining([
      'https://platform.openai.com/api-keys',
      'https://console.mistral.ai/api-keys',
      'https://platform.deepseek.com/api_keys',
      'https://aistudio.google.com/app/apikey',
      '/profile-edit?tab=api-keys#bibbi-keys',
    ]));
    expect(screen.getByRole('img').getAttribute('alt')).toMatch(/octopus/);
    expect(document.body.textContent).toMatch(/deleted after 7 days/);
  });

  it('says when the saved key was rejected', () => {
    inRouter(<BibbiSetupGuide rejectedProvider="openai" />);
    expect(document.body.textContent).toContain('// your openai key was rejected');
  });
});

describe('ChatComposer', () => {
  it('sends on Enter, adds a line on Shift+Enter, and stops on Escape while bibbi is busy', () => {
    const onSend = vi.fn();
    const onStop = vi.fn();
    const { rerender } = render(<ChatComposer busy={false} onSend={onSend} onStop={onStop} />);
    const box = screen.getByLabelText('message bibbi');
    fireEvent.change(box, { target: { value: 'hello' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('hello');
    rerender(<ChatComposer busy onSend={onSend} onStop={onStop} />);
    fireEvent.keyDown(screen.getByLabelText('message bibbi'), { key: 'Escape' });
    expect(onStop).toHaveBeenCalled();
  });
});

describe('ChatComposer stop button', () => {
  it('replaces send with a filled stop button while bibbi works, which stops everything', async () => {
    const onStop = vi.fn();
    render(<ChatComposer busy onSend={() => {}} onStop={onStop} />);
    expect(screen.queryByRole('button', { name: 'send' })).toBeNull();
    const stop = screen.getByRole('button', { name: 'stop bibbi' });
    expect(stop.className).toContain('bg-primary');
    expect(stop.getAttribute('title')).toBe('stop (esc)');
    await userEvent.click(stop);
    expect(onStop).toHaveBeenCalledTimes(1);
  });
});

describe('ChatComposer layout', () => {
  it('puts the send button inside the text box, and swaps it for stop while bibbi is busy', () => {
    const { rerender } = render(<ChatComposer busy={false} onSend={() => {}} onStop={() => {}} />);
    const box = screen.getByLabelText('message bibbi');
    const wrapper = box.closest('[data-composer]')!;
    expect(wrapper.contains(screen.getByRole('button', { name: 'send' }))).toBe(true);
    rerender(<ChatComposer busy onSend={() => {}} onStop={() => {}} />);
    expect(wrapper.contains(screen.getByRole('button', { name: 'stop bibbi' }))).toBe(true);
  });
});

describe('ChatSwitcher', () => {
  const conversations = [
    { id: 'c1', title: 'maps vs charts', vault_id: 'v1', created_at: '', last_message_at: '', expires_at: new Date(Date.now() + 3 * 86400000).toISOString() },
    { id: 'c2', title: '', vault_id: null, created_at: '', last_message_at: '', expires_at: new Date(Date.now() + 7 * 86400000).toISOString() },
  ];

  it('shows the open chat, and lists chats with their vault and expiry, delete and export', () => {
    const onDelete = vi.fn();
    const onExport = vi.fn();
    inRouter(<ChatSwitcher conversations={conversations} activeId="c1" vaults={[{ id: 'v1', name: 'vis papers' }]} onDelete={onDelete} onExport={onExport} />);
    const trigger = screen.getByRole('button', { name: /maps vs charts/ });
    fireEvent.click(trigger);
    expect(screen.getByRole('link', { name: /maps vs charts/ }).getAttribute('href')).toBe('/bibbi/chat/c1');
    expect(document.body.textContent).toContain('vis papers • expires_in_3d');
    expect(document.body.textContent).toContain('all_vaults • expires_in_7d');
    fireEvent.click(screen.getByRole('button', { name: 'delete chat maps vs charts' }));
    expect(onDelete).toHaveBeenCalledWith('c1');
    fireEvent.click(screen.getByRole('button', { name: /maps vs charts/ }));
    fireEvent.click(screen.getByRole('button', { name: /export markdown/ }));
    expect(onExport).toHaveBeenCalledWith('markdown');
  });
});

describe('ChatMessages while an answer finishes', () => {
  it('shows the finishing answer once, not also the stored copy', () => {
    const messages: BibbiMessage[] = [
      { id: 'u1', seq: 1, role: 'user', content: 'go' },
      { id: 'm7', seq: 2, role: 'assistant', content: 'final words' },
    ];
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener: () => {}, removeEventListener: () => {} }));
    inRouter(<ChatMessages messages={messages} pendingUserText={null} streamingText="final words" streamingReasoning="" streamingMessageId="m7" onSettled={() => {}} status="idle" thinkingSeconds={{}} />);
    expect(document.body.textContent?.split('final words').length).toBe(2);
  });
});

describe('ChatSwitcher while loading', () => {
  it('says it is loading, never "no chats yet", until the list has arrived', () => {
    const { rerender } = inRouter(<ChatSwitcher conversations={null} activeId={null} vaults={[]} onDelete={() => {}} onExport={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /chats/ }));
    expect(document.body.textContent).toContain('// loading chats...');
    expect(document.body.textContent).not.toContain('no chats yet');
    rerender(<MemoryRouter><ChatSwitcher conversations={[]} activeId={null} vaults={[]} onDelete={() => {}} onExport={() => {}} /></MemoryRouter>);
    expect(document.body.textContent).toContain('// no chats yet');
  });
});

describe('NewChatMenu', () => {
  it('starts a chat about a chosen vault, or all of them', () => {
    const onNew = vi.fn();
    render(<NewChatMenu vaults={[{ id: 'v1', name: 'vis papers' }]} onNew={onNew} />);
    fireEvent.click(screen.getByRole('button', { name: 'new_chat' }));
    fireEvent.click(screen.getByRole('button', { name: 'vis papers' }));
    expect(onNew).toHaveBeenCalledWith('v1');
    fireEvent.click(screen.getByRole('button', { name: 'new_chat' }));
    fireEvent.click(screen.getByRole('button', { name: 'all my vaults' }));
    expect(onNew).toHaveBeenCalledWith(null);
  });
});

describe('ChatMessages citations', () => {
  const messages: BibbiMessage[] = [
    { id: 'm1', seq: 1, role: 'user', content: 'find maps' },
    { id: 'm2', seq: 2, role: 'assistant', content: '', tool_calls: [{ id: 'call_1', name: 'search_papers', arguments: '{"vault_id":"v1","q":"maps"}' }] },
    { id: 'm3', seq: 3, role: 'tool', content: JSON.stringify({ papers: [{ id: 'p1', title: 'Maps beat charts?', authors: ['Ada Lovelace', 'Alan Turing'], year: 2021, venue: 'CHI', doi: '10.1000/maps', abstract: 'we compare maps and charts' }], total: 1, page: 1 }), tool_call_id: 'call_1', tool_name: 'search_papers' },
    { id: 'm4', seq: 4, role: 'assistant', content: 'this one [[item:p1]], not [[item:zz]]', reasoning: 'checking' },
  ];

  it('knows each cited paper\'s details and vault from the tool results', () => {
    expect(paperIndexFrom(messages).get('p1')).toEqual({
      title: 'Maps beat charts?', vaultId: 'v1', authors: ['Ada Lovelace', 'Alan Turing'], year: 2021, venue: 'CHI', doi: '10.1000/maps', abstract: 'we compare maps and charts', bibkey: 'lovelace2021maps',
    });
  });

  it('shows a cited paper as a chip, and an unknown one as plain text', () => {
    inRouter(<ChatMessages messages={messages} pendingUserText={null} streamingText="" streamingReasoning="" status="idle" thinkingSeconds={{}} />);
    expect(screen.getByRole('button', { name: /Maps beat charts\?/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Maps beat charts\?/ })).toBeNull();
    expect(document.body.textContent).toContain('[paper not in your vaults]');
    expect(screen.getByText('find maps')).toBeTruthy();
    expect(document.body.textContent).not.toContain('"papers"');
  });

  it('clicking a cited paper shows its details, with a link that opens it in a new tab', async () => {
    inRouter(<ChatMessages messages={messages} pendingUserText={null} streamingText="" streamingReasoning="" status="idle" thinkingSeconds={{}} />);
    await userEvent.setup().click(screen.getByRole('button', { name: /Maps beat charts\?/ }));
    const card = await screen.findByRole('dialog');
    expect(within(card).getByText('Maps beat charts?')).toBeTruthy();
    expect(within(card).getByText('Ada Lovelace, Alan Turing')).toBeTruthy();
    expect(within(card).getByText('2021 · CHI')).toBeTruthy();
    expect(within(card).getByText('we compare maps and charts')).toBeTruthy();
    expect(await within(card).findByText('#graphs')).toBeTruthy();
    const open = within(card).getByRole('link', { name: /open paper/ });
    expect(open.getAttribute('href')).toBe('/vault/v1?paper=p1');
    expect(open.getAttribute('target')).toBe('_blank');
    expect(open.getAttribute('rel')).toContain('noopener');
    expect(within(card).getByRole('link', { name: '10.1000/maps' }).getAttribute('href')).toBe('https://doi.org/10.1000/maps');
  });
});

describe('paper card on hover', () => {
  const messages: BibbiMessage[] = [
    { id: 'm2', seq: 2, role: 'assistant', content: '', tool_calls: [{ id: 'call_1', name: 'search_papers', arguments: '{"vault_id":"v1"}' }] },
    { id: 'm3', seq: 3, role: 'tool', content: JSON.stringify({ papers: [{ id: 'p1', title: 'Maps beat charts?' }] }), tool_call_id: 'call_1', tool_name: 'search_papers' },
    { id: 'm4', seq: 4, role: 'assistant', content: 'this one [[item:p1]]' },
  ];

  it('opens when the pointer rests on the paper, and closes when it leaves', async () => {
    const user = userEvent.setup();
    inRouter(<ChatMessages messages={messages} pendingUserText={null} streamingText="" streamingReasoning="" status="idle" thinkingSeconds={{}} />);
    const pill = screen.getByRole('button', { name: /Maps beat charts\?/ });
    await user.hover(pill);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    await user.unhover(pill);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('stays open while the pointer moves onto the card', async () => {
    const user = userEvent.setup();
    inRouter(<ChatMessages messages={messages} pendingUserText={null} streamingText="" streamingReasoning="" status="idle" thinkingSeconds={{}} />);
    const pill = screen.getByRole('button', { name: /Maps beat charts\?/ });
    await user.hover(pill);
    const card = await screen.findByRole('dialog');
    await user.unhover(pill);
    await user.hover(card);
    await new Promise((r) => setTimeout(r, 400));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('SharedVaultNotice', () => {
  it('says once, per vault, that the owner allowed bibbi and where questions go', async () => {
    localStorage.clear();
    const { SharedVaultNotice } = await import('./SharedVaultNotice');
    const { unmount } = render(<SharedVaultNotice vaultId="v1" vaultName="lab reading list" />);
    expect(screen.getByText(/lab reading list is shared with you: its owner allowed bibbi here/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'got it' }));
    expect(screen.queryByText(/its owner allowed bibbi here/)).not.toBeInTheDocument();
    unmount();
    render(<SharedVaultNotice vaultId="v1" vaultName="lab reading list" />);
    expect(screen.queryByText(/its owner allowed bibbi here/)).not.toBeInTheDocument();
    render(<SharedVaultNotice vaultId="v2" vaultName="another" />);
    expect(screen.getByText(/another is shared with you/)).toBeInTheDocument();
  });
});

describe('bibbi working, with a model that shares no thinking', () => {
  const base = { messages: [] as never[], streamingText: '', streamingReasoning: '', streamingMessageId: null, pendingUserText: 'hi', thinkingSeconds: {} };
  const word = () => screen.getByRole('status', { name: 'bibbi is working' }).textContent ?? '';
  const isThinkingWord = (text: string) => THINKING_WORDS.some(([present]) => text === `// ${present}...`);

  it('shows a thinking word while bibbi waits for its first word', () => {
    inRouter(<ChatMessages {...base} status="streaming" />);
    expect(isThinkingWord(word())).toBe(true);
  });

  it('shows it while tools run, above what bibbi is doing', () => {
    const calling = [{ id: 'a1', seq: 1, role: 'assistant' as const, content: '', tool_calls: [{ id: 'c1', name: 'pdf_outline', arguments: '{"vault_id":"v1","item_id":"p1"}' }] }];
    inRouter(<ChatMessages {...base} messages={calling} status="running_tools" vaults={new Map([['v1', { name: 'graphs', members: false }]])} />);
    expect(isThinkingWord(word())).toBe(true);
    expect(screen.getByText(/\/\/ opening_pdf/)).toBeTruthy();
  });

  it('gives way to the answer, to the model\'s own thinking, and goes once bibbi is done', () => {
    const { rerender } = inRouter(<ChatMessages {...base} status="streaming" streamingText="maps win" />);
    expect(screen.queryByRole('status', { name: 'bibbi is working' })).toBeNull();
    rerender(<MemoryRouter><ChatMessages {...base} status="streaming" streamingReasoning="let me look" /></MemoryRouter>);
    expect(screen.queryByRole('status', { name: 'bibbi is working' })).toBeNull();
    rerender(<MemoryRouter><ChatMessages {...base} status="idle" /></MemoryRouter>);
    expect(screen.queryByRole('status', { name: 'bibbi is working' })).toBeNull();
  });
});
