import { describe, expect, it } from 'vitest';
import { replaceCiteIds } from './bibbiCiteKeys';

const ID = '3f2c9a1e-0b7d-4c55-9e8a-1d2f3a4b5c6d';
const keys: Record<string, string> = { [ID]: 'dao2022flashattention', other: 'smith2020x' };
const keyFor = (id: string) => keys[id];

describe('replaceCiteIds', () => {
  it('swaps a paper id in \\cite for its bibkey', () => {
    expect(replaceCiteIds(`as shown \\cite{${ID}}.`, keyFor)).toBe('as shown \\cite{dao2022flashattention}.');
  });

  it('handles \\citep with an optional argument and keeps unknown keys in order', () => {
    expect(replaceCiteIds(`\\citep[p.~3]{${ID}, unknown2021,other}`, keyFor)).toBe('\\citep[p.~3]{dao2022flashattention, unknown2021,smith2020x}');
  });

  it('covers \\citet and \\autocite, and leaves text without citations alone', () => {
    expect(replaceCiteIds(`\\citet{${ID}} and \\autocite{other}`, keyFor)).toBe('\\citet{dao2022flashattention} and \\autocite{smith2020x}');
    expect(replaceCiteIds(`plain ${ID} {${ID}}`, keyFor)).toBe(`plain ${ID} {${ID}}`);
  });
});

describe('replaceCiteIdsInLatexBlocks keeps $ as written', async () => {
  const { replaceCiteIdsInLatexBlocks } = await import('./bibbiCiteKeys');
  it("doesn't read $$, $' or $& as replacement patterns", () => {
    const md = "```latex\n$$E=mc^2$$ cost $' and $& \\cite{" + ID + "}\n```\nafter";
    expect(replaceCiteIdsInLatexBlocks(md, keyFor)).toBe("```latex\n$$E=mc^2$$ cost $' and $& \\cite{dao2022flashattention}\n```\nafter");
  });
});
