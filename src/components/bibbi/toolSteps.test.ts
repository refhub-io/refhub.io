import { describe, expect, it } from 'vitest';
import { toolStepsFrom } from './toolSteps';
import type { BibbiMessage } from '@/lib/bibbi';
import type { PaperIndex } from './paperIndex';

const papers: PaperIndex = new Map([['p1', { title: 'FlashAttention', vaultId: 'v1', authors: [], year: 2022, venue: null, doi: null, abstract: null, bibkey: null }]]);
const vaults = new Map([['v1', { name: 'graphs', members: false }]]);
const ask = (id: string, calls: [string, string, unknown][]): BibbiMessage => ({
  id, seq: 1, role: 'assistant', content: '', tool_calls: calls.map(([cid, name, args]) => ({ id: cid, name, arguments: typeof args === 'string' ? args : JSON.stringify(args) })),
});
const result = (cid: string, name: string, content: unknown): BibbiMessage => ({ id: `t-${cid}`, seq: 2, role: 'tool', tool_call_id: cid, tool_name: name, content: typeof content === 'string' ? content : JSON.stringify(content) });

describe('toolStepsFrom', () => {
  it('names the paper, the section and the vault, and counts search results', () => {
    const steps = toolStepsFrom([
      ask('a1', [['c1', 'search_papers', { vault_id: 'v1', q: 'attention' }], ['c2', 'read_pdf', { vault_id: 'v1', item_id: 'p1', section_id: '3' }]]),
      result('c1', 'search_papers', { papers: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }] }),
      result('c2', 'read_pdf', { text: '…' }),
    ], new Set(), papers, vaults);
    expect(steps).toEqual([
      { callId: 'c1', messageId: 'a1', name: 'search_papers', verb: 'searching_papers', paperId: null, detail: '"attention" in graphs → 3 papers', status: 'done', error: null },
      { callId: 'c2', messageId: 'a1', name: 'read_pdf', verb: 'reading_pdf', paperId: 'p1', detail: '§ 3', status: 'done', error: null },
    ]);
  });

  it('marks a failed step with its error, and pages for read_pdf', () => {
    const [step] = toolStepsFrom([ask('a1', [['c1', 'read_pdf', { item_id: 'p1', from_page: 4, to_page: 6 }]]), result('c1', 'read_pdf', { error: 'no_pdf', message: 'no pdf found' })], new Set(), papers);
    expect(step).toMatchObject({ verb: 'reading_pdf', detail: 'pages 4–6', status: 'failed', error: 'no pdf found' });
  });

  it('keeps a step whose arguments or result are not JSON', () => {
    const [step] = toolStepsFrom([ask('a1', [['c1', 'get_paper', '{not json']]), result('c1', 'get_paper', 'oops')], new Set(), papers);
    expect(step).toMatchObject({ verb: 'reading_paper', paperId: null, status: 'done' });
  });

  it('is running until its result arrives or it finished this round', () => {
    const msgs = [ask('a1', [['c1', 'pdf_outline', { item_id: 'p1' }], ['c2', 'list_tags', { vault_id: 'v1' }]])];
    expect(toolStepsFrom(msgs, new Set(['c1']), papers).map((s) => [s.verb, s.status])).toEqual([['opening_pdf', 'done'], ['listing_tags', 'running']]);
  });

  it('names proposals by their kind', () => {
    const [step] = toolStepsFrom([ask('a1', [['c1', 'propose_tags', { item_ids: ['p1'] }]])], new Set(['c1']), papers);
    expect(step).toMatchObject({ verb: 'proposing', detail: 'tags' });
  });
});

describe('toolStepsFrom when tools aren\'t running', () => {
  it('shows a call with no result as not run, once bibbi stopped or failed', () => {
    const msgs = [ask('a1', [['c1', 'list_tags', { vault_id: 'v1' }]])];
    expect(toolStepsFrom(msgs, new Set(), papers, undefined, false)[0].status).toBe('not_run');
    expect(toolStepsFrom(msgs, new Set(), papers, undefined, true)[0].status).toBe('running');
  });
});
