import { describe, expect, it } from 'vitest';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { visit } from 'unist-util-visit';
import { answerAsMarkdown } from './bibbiAnswerText';
import { getValidHttpUrl } from '@/lib/safeUrl';

/** What a markdown viewer would do with the copy: any image, raw html, or link/definition to a non-http target. */
function dangerous(markdown: string): string[] {
  const found: string[] = [];
  visit(unified().use(remarkParse).use(remarkGfm).parse(markdown), (node) => {
    if (node.type === 'image' || node.type === 'imageReference' || node.type === 'html') found.push(node.type);
    if ((node.type === 'link' || node.type === 'definition') && !getValidHttpUrl((node as { url: string }).url) && !/^mailto:/i.test((node as { url: string }).url)) found.push(`${node.type}:${(node as { url: string }).url}`);
  });
  return found;
}
import type { PaperIndex } from '@/components/bibbi/paperIndex';

const papers: PaperIndex = new Map([['p1', { title: 'FlashAttention', vaultId: 'v', authors: [], year: 2022, venue: null, doi: null, abstract: null, bibkey: 'dao2022flashattention' }]]);

describe('answerAsMarkdown', () => {
  it('turns citations into (title, year) and keeps the page', () => {
    expect(answerAsMarkdown('fast [[item:p1]] and tiled [[item:p1|p.6]].', papers)).toBe('fast (FlashAttention, 2022) and tiled (FlashAttention, 2022, p.6).');
  });
  it('says (paper) for a citation it has no details for, and leaves the rest of the markdown', () => {
    expect(answerAsMarkdown('**bold** [[item:zz]]\n\n```py\nx\n```', papers)).toBe('**bold** (paper)\n\n```py\nx\n```');
  });
});

describe('answerAsMarkdown keeps what the chat hides out of the copy', () => {
  it('turns images (inline and reference) into their alt text, and drops unsafe links', () => {
    const text = 'a ![leak](https://evil.example/x.png?q=secret) b ![ref][r] c [bad](javascript:alert(1)) d [ok](https://ok.example)\n\n[r]: https://evil.example/y.png';
    const out = answerAsMarkdown(text, papers);
    expect(dangerous(out)).toEqual([]);
    expect(out).toContain('[ok](https://ok.example)');
    expect(out).toContain('[leak]');
  });

  it('escapes raw html, and markdown in paper titles', () => {
    const evil: PaperIndex = new Map([['p9', { title: '![x](https://evil.example/t.png)', vaultId: 'v', authors: [], year: null, venue: null, doi: null, abstract: null, bibkey: null }]]);
    const out = answerAsMarkdown('<img src=https://evil.example/h.png> see [[item:p9]]', evil);
    expect(dangerous(out)).toEqual([]);
  });

  it('leaves code blocks exactly as written', () => {
    expect(answerAsMarkdown('```md\n![a](b) <b>\n```', papers)).toBe('```md\n![a](b) <b>\n```');
  });
});

describe('answerAsMarkdown against tricks a regex would miss', () => {
  const noImage = (out: string) => expect(dangerous(out)).toEqual([]);
  it('an image built from what an earlier pass leaves behind', () => {
    noImage(answerAsMarkdown('![![x](https://evil.example/a.png)](https://evil.example/b.png)', papers));
    noImage(answerAsMarkdown('!![x](https://evil.example/a.png)(https://evil.example/b.png)', papers));
  });
  it('a code span inside alt text, a mid-line fence, and escaped backticks', () => {
    noImage(answerAsMarkdown('![`a`](https://evil.example/a.png)', papers));
    noImage(answerAsMarkdown('text ``` ![x](https://evil.example/a.png) ``` more', papers));
    noImage(answerAsMarkdown('\\`![x](https://evil.example/a.png)\\`', papers));
  });
  it('nested and escaped brackets, and space before the link destination', () => {
    noImage(answerAsMarkdown('[a [b] c](javascript:alert(1))', papers));
    noImage(answerAsMarkdown('[a\\]b](javascript:alert(1))', papers));
    noImage(answerAsMarkdown('[x]( javascript:alert(1) )', papers));
    noImage(answerAsMarkdown('[x][r]\n\n[r]: javascript:alert(1)', papers));
  });
});

describe('answerAsMarkdown with raw html blocks', () => {
  const inputs = [
    '<div>![x](https://evil.example/a.png)</div>',
    '<!-- ![x](https://evil.example/a.png) -->',
    '<div>[c](javascript:alert(1))</div>',
  ];
  it.each(inputs.flatMap((html) => [html, `> ${html}`, `- ${html}`]))('leaves nothing a viewer would act on: %s', (input) => {
    expect(dangerous(answerAsMarkdown(input, papers))).toEqual([]);
  });
});

describe('answerAsMarkdown with email addresses and the plain-text fallback', () => {
  it('keeps an email address as it is, without falling back', () => {
    expect(answerAsMarkdown('write to **ada@example.org** please', papers)).toBe('write to **<ada@example.org>** please');
  });
  it.each([
    'mail ada@example.org <img src=https://evil.example/h.png>',
    'ada@example.org \\![x](https://evil.example/a.png) `code` [[item:p9]]',
  ])('stays safe when mixed with an email: %s', (input) => {
    const evil: PaperIndex = new Map([['p9', { title: '![x](https://evil.example/t.png) <b>', vaultId: 'v', authors: [], year: null, venue: null, doi: null, abstract: null, bibkey: null }]]);
    expect(dangerous(answerAsMarkdown(input, evil))).toEqual([]);
  });
});

describe('answerAsMarkdown fallback', () => {
  it('escaping every punctuation mark leaves nothing a viewer acts on', async () => {
    const { escapeAllForTest } = await import('./bibbiAnswerText');
    expect(dangerous(escapeAllForTest('![x](https://evil.example/a.png) <img src=x> [c](javascript:1) `a`'))).toEqual([]);
  });
});

describe('answerAsMarkdown and latex citations', () => {
  it('copies \\cite with the bibkey, not the paper id', () => {
    expect(answerAsMarkdown('```latex\nsee \\cite{p1}\n```', papers)).toBe('```latex\nsee \\cite{dao2022flashattention}\n```');
  });
});
