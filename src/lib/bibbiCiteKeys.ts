/**
 * In LaTeX bibbi should cite with the paper's bibkey (refhub-io/refhub.io#447). When it writes a
 * paper id instead, this swaps in the bibkey: keys inside \cite, \citep, \citet, \autocite and the
 * like, after any [optional] arguments. Keys keyFor doesn't know are left exactly as written.
 */
const CITE = /(\\[a-zA-Z]*cite[a-zA-Z]*\*?(?:\[[^\]]*\]){0,2}\{)([^}]*)\}/g;

export function replaceCiteIds(code: string, keyFor: (id: string) => string | undefined): string {
  return code.replace(CITE, (_m, head: string, keys: string) => {
    const swapped = keys.split(',').map((part) => {
      const id = part.trim();
      const key = id ? keyFor(id) : undefined;
      return key ? part.replace(id, () => key) : part;
    });
    return `${head}${swapped.join(',')}}`;
  });
}

const LATEX_FENCE = /(^|\n)(```|~~~)[ \t]*(latex|tex|bibtex)\b[^\n]*\n([\s\S]*?)\n\2/g;

/** Applies replaceCiteIds inside fenced latex, tex and bibtex blocks of a markdown text. */
export function replaceCiteIdsInLatexBlocks(markdown: string, keyFor: (id: string) => string | undefined): string {
  return markdown.replace(LATEX_FENCE, (block, lead: string, fence: string, lang: string, body: string) =>
    block.replace(body, () => replaceCiteIds(body, keyFor)));
}
