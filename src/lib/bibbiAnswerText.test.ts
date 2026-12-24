import { describe, expect, it } from 'vitest';
import { answerAsMarkdown } from './bibbiAnswerText';
import type { PaperIndex } from '@/components/bibbi/paperIndex';

const papers: PaperIndex = new Map([['p1', { title: 'FlashAttention', vaultId: 'v', authors: [], year: 2022, venue: null, doi: null, abstract: null, bibkey: 'dao2022flashattention' }]]);

describe('answerAsMarkdown', () => {
  it('turns citations into (title, year) and keeps the page', () => {
    expect(answerAsMarkdown('fast [[item:p1]] and tiled [[item:p1|p.6]].', papers)).toBe('fast (FlashAttention, 2022) and tiled (FlashAttention, 2022, p.6).');
  });
  it('says (paper) for a citation it has no details for, and leaves the rest of the markdown', () => {
    expect(answerAsMarkdown('**bold** [[item:zz]]\n```py\nx\n```', papers)).toBe('**bold** (paper)\n```py\nx\n```');
  });
});
