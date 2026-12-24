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

describe('answerAsMarkdown keeps what the chat hides out of the copy', () => {
  it('turns images (inline and reference) into their alt text, and drops unsafe links', () => {
    const text = 'a ![leak](https://evil.example/x.png?q=secret) b ![ref][r] c [bad](javascript:alert(1)) d [ok](https://ok.example)\n\n[r]: https://evil.example/y.png';
    const out = answerAsMarkdown(text, papers);
    expect(out).not.toContain('evil.example/x.png');
    expect(out).not.toContain('![');
    expect(out).not.toContain('javascript:');
    expect(out).toContain('[ok](https://ok.example)');
    expect(out).toContain('[leak]');
  });

  it('escapes raw html, and markdown in paper titles', () => {
    const evil: PaperIndex = new Map([['p9', { title: '![x](https://evil.example/t.png)', vaultId: 'v', authors: [], year: null, venue: null, doi: null, abstract: null, bibkey: null }]]);
    const out = answerAsMarkdown('<img src=https://evil.example/h.png> see [[item:p9]]', evil);
    expect(out).not.toMatch(/<img/);
    expect(out).not.toContain('![x](');
  });

  it('leaves code blocks exactly as written', () => {
    expect(answerAsMarkdown('```md\n![a](b) <b>\n```', papers)).toBe('```md\n![a](b) <b>\n```');
  });
});
