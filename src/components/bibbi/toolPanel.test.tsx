import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ToolCallsPanel } from './ToolCallsPanel';
import { ChatMessages } from './ChatMessages';
import type { ToolStep } from './toolSteps';
import type { BibbiMessage } from '@/lib/bibbi';

const step = (n: number, messageId: string): ToolStep => ({ callId: `c${n}`, messageId, name: 'list_tags', verb: `step_${n}`, paperId: null, detail: null, status: 'done', error: null });

describe('ToolCallsPanel', () => {
  it('is not there when the chat used no tools', () => {
    const { container } = render(<MemoryRouter><ToolCallsPanel steps={[]} papers={new Map()} onJump={() => {}} /></MemoryRouter>);
    expect(container.textContent).toBe('');
  });

  it('starts collapsed, lists every call when opened, and jumps to the message of the one clicked', async () => {
    const onJump = vi.fn();
    render(<MemoryRouter><ToolCallsPanel steps={[step(1, 'a1'), step(2, 'a1'), step(3, 'a5')]} papers={new Map()} onJump={onJump} /></MemoryRouter>);
    const toggle = screen.getByRole('button', { name: /3 tool calls/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(/step_3/)).toBeNull();
    await userEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: /step_3/ }));
    expect(onJump).toHaveBeenCalledWith('a5');
  });
});

describe('ToolCallsPanel rows', () => {
  it("names the paper as text, so a row's jump button holds no other button", async () => {
    const papers = new Map([['p1', { title: 'FlashAttention', vaultId: 'v1', authors: [], year: 2022, venue: null, doi: null, abstract: null, bibkey: null }]]);
    const withPaper: ToolStep = { ...step(1, 'a1'), verb: 'opening_pdf', paperId: 'p1' };
    const { container } = render(<MemoryRouter><ToolCallsPanel steps={[withPaper]} papers={papers} onJump={() => {}} /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: /1 tool call/ }));
    expect(screen.getByRole('button', { name: /opening_pdf.*FlashAttention/ })).toBeTruthy();
    expect(container.querySelector('button button')).toBeNull();
  });
});

describe('ToolStepLine with a paper bibbi has no details for', () => {
  it('still says something after the colon', async () => {
    const { ToolStepLine } = await import('./ToolStepLine');
    render(<MemoryRouter><ToolStepLine step={{ ...step(1, 'a1'), verb: 'opening_pdf', paperId: 'zz' }} papers={new Map()} /></MemoryRouter>);
    expect(screen.getByText(/opening_pdf:/).parentElement?.textContent).toMatch(/opening_pdf:.*a paper/);
  });
});

describe('a turn shows its last tool call', () => {
  it('shows only the last step of a turn and how many more, with no activity list', () => {
    const calls = (id: string, ids: string[]): BibbiMessage => ({ id, seq: 1, role: 'assistant', content: '', tool_calls: ids.map((c) => ({ id: c, name: 'list_tags', arguments: '{}' })) });
    const messages: BibbiMessage[] = [
      { id: 'u1', seq: 0, role: 'user', content: 'tags?' },
      calls('a1', ['c1', 'c2']),
      calls('a2', ['c3']),
      { id: 'a3', seq: 5, role: 'assistant', content: 'here they are' },
    ];
    const { container } = render(<MemoryRouter><ChatMessages messages={messages} pendingUserText={null} streamingText="" streamingReasoning="" status="idle" finishedCallIds={['c1', 'c2', 'c3']} thinkingSeconds={{}} /></MemoryRouter>);
    expect(screen.getAllByText(/listing_tags/)).toHaveLength(1);
    expect(screen.getByText(/\+2 more/)).toBeTruthy();
    expect(container.querySelector('ul[aria-live]')).toBeNull();
    expect(container.querySelector('#bibbi-msg-a2')).toBeTruthy();
    // A message that only made calls is an anchor for jumps, not a block that adds space.
    expect(container.querySelector('#bibbi-msg-a2')?.className).toContain('contents');
  });
});
