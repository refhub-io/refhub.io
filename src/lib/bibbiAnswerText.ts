import type { PaperIndex } from '@/components/bibbi/paperIndex';

const CITATION = /\[\[item:([0-9a-zA-Z-]+)(?:\|([^\]]{1,40}))?\]\]/g;

/** bibbi's answer as markdown to paste elsewhere: each [[item:…]] becomes "(Title, year, p.N)". */
export function answerAsMarkdown(text: string, papers: PaperIndex): string {
  return text.replace(CITATION, (_m, id: string, where?: string) => {
    const paper = papers.get(id);
    const parts = paper ? [paper.title, paper.year ? String(paper.year) : null] : ['paper'];
    if (where) parts.push(where);
    return `(${parts.filter(Boolean).join(', ')})`;
  });
}
