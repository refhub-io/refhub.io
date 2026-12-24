import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BibbiMarkdown } from './BibbiMarkdown';

const ID = '3f2c9a1e-0b7d-4c55-9e8a-1d2f3a4b5c6d';
const md = (text: string, bibkeyFor?: (id: string) => string | undefined) =>
  render(<BibbiMarkdown text={text} renderCitation={() => null} bibkeyFor={bibkeyFor} />);

afterEach(() => vi.restoreAllMocks());

describe('bibbi code blocks', () => {
  it('names the language, highlights the code and offers copy', () => {
    const { container } = md('```python\ndef f(x):\n    return x\n```');
    expect(screen.getByText('// python')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'copy code' })).toBeTruthy();
    expect(container.querySelector('pre code .hljs-keyword')).toBeTruthy();
  });

  it('shows a block with no language without a label, and still offers copy', () => {
    const { container } = md('```\nplain text\n```');
    expect(container.querySelector('pre')?.textContent).toContain('plain text');
    expect(screen.queryByText(/^\/\/ /)).toBeNull();
    expect(screen.getByRole('button', { name: 'copy code' })).toBeTruthy();
  });

  it('copies the code, without the trailing newline', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    md('```bash\nnpm test\n```');
    await userEvent.click(screen.getByRole('button', { name: 'copy code' }));
    expect(writeText).toHaveBeenCalledWith('npm test');
    await waitFor(() => expect(screen.getByRole('button', { name: 'copied' })).toBeTruthy());
  });

  it("doesn't break when the clipboard refuses", async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true });
    md('```\nx\n```');
    await userEvent.click(screen.getByRole('button', { name: 'copy code' }));
    expect(screen.getByRole('button', { name: 'copy code' })).toBeTruthy();
  });

  it('shows and copies a latex \\cite with the bibkey, not the paper id', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { container } = md(`\`\`\`latex\nas in \\cite{${ID}}\n\`\`\``, (id) => (id === ID ? 'dao2022flashattention' : undefined));
    expect(container.querySelector('pre')?.textContent).toContain('\\cite{dao2022flashattention}');
    expect(container.querySelector('pre')?.textContent).not.toContain(ID);
    await userEvent.click(screen.getByRole('button', { name: 'copy code' }));
    expect(writeText).toHaveBeenCalledWith('as in \\cite{dao2022flashattention}');
  });
});

describe('paper index bibkeys', () => {
  it("takes the tool's bibkey, else makes the export's key from the paper", async () => {
    const { paperIndexFrom } = await import('./paperIndex');
    const index = paperIndexFrom([
      { id: 'a1', seq: 1, role: 'assistant', content: '', tool_calls: [{ id: 'c1', name: 'search_papers', arguments: '{"vault_id":"v"}' }] },
      { id: 't1', seq: 2, role: 'tool', tool_call_id: 'c1', tool_name: 'search_papers', content: JSON.stringify({ papers: [
        { id: 'p1', title: 'Kept', authors: ['Ann Smith'], year: 2020, bibkey: 'smith2020custom' },
        { id: 'p2', title: 'FlashAttention: Fast', authors: ['Tri Dao'], year: 2022 },
      ] }) },
    ]);
    expect(index.get('p1')?.bibkey).toBe('smith2020custom');
    expect(index.get('p2')?.bibkey).toBe('dao2022flashattention');
  });
});

describe('copy answer', () => {
  it('copies a finished answer as markdown, and has no copy while it streams', async () => {
    const { MemoryRouter } = await import('react-router-dom');
    const { ChatMessages } = await import('./ChatMessages');
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const base = { streamingText: '', streamingReasoning: '', pendingUserText: null, thinkingSeconds: {} };
    const { rerender } = render(<MemoryRouter><ChatMessages {...base} status="idle" messages={[{ id: 'm1', seq: 1, role: 'assistant', content: 'the **answer**' }]} /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'copy answer' }));
    expect(writeText).toHaveBeenCalledWith('the **answer**');
    rerender(<MemoryRouter><ChatMessages {...base} status="streaming" messages={[]} streamingText="partial" /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: 'copy answer' })).toBeNull();
  });
});

describe('long lines', () => {
  it('wraps latex and plain blocks, and keeps code on its lines', () => {
    const { container } = md('```latex\nlong paragraph\n```\n\n```python\nx = 1\n```\n\n```\nplain\n```');
    const [latexPre, pythonPre, plainPre] = [...container.querySelectorAll('pre')];
    expect(latexPre.className).toContain('whitespace-pre-wrap');
    expect(plainPre.className).toContain('whitespace-pre-wrap');
    expect(pythonPre.className).not.toContain('whitespace-pre-wrap');
  });
});
