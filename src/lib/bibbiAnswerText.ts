import type { PaperIndex } from '@/components/bibbi/paperIndex';
import { getValidHttpUrl } from '@/lib/safeUrl';

const CITATION = /\[\[item:([0-9a-zA-Z-]+)(?:\|([^\]]{1,40}))?\]\]/g;
/** Fenced blocks and inline code: copied exactly as written. */
const CODE = /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`)/;
const IMAGE = /!\[([^\]]*)\](?:\((?:[^()\s]|\([^()\s]*\))*[^)]*\)|\[[^\]]*\])?/g;
const LINK = /\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))+)[^)]*\)/g;
const DEFINITION = /^[ \t]*\[[^\]]+\]:[ \t]*(\S+).*$/gm;
const MARKDOWN_CHARS = /[\\`*_[\]()!<>#|]/g;

const escapeMarkdown = (value: string) => value.replace(MARKDOWN_CHARS, (c) => `\\${c}`);

/**
 * The text outside code, under the chat's own rules (BibbiMarkdown), so a pasted copy can't do what
 * the chat never shows: images become their alt text, links keep only http(s) targets, raw HTML is
 * escaped, and citations become "(Title, year, p.N)" with the title's markdown escaped.
 */
function safeProse(text: string, papers: PaperIndex): string {
  return text
    .replace(IMAGE, (_m, alt: string) => `[${alt || 'image'}]`)
    .replace(LINK, (whole, label: string, url: string) => {
      if (whole.startsWith('[[item:')) return whole;
      return getValidHttpUrl(url) ? `[${label}](${url})` : label;
    })
    .replace(DEFINITION, (line, url: string) => (getValidHttpUrl(url) ? line : ''))
    .replace(/</g, '&lt;')
    .replace(CITATION, (_m, id: string, where?: string) => {
      const paper = papers.get(id);
      const parts = paper ? [escapeMarkdown(paper.title), paper.year ? String(paper.year) : null] : ['paper'];
      if (where) parts.push(escapeMarkdown(where));
      return `(${parts.filter(Boolean).join(', ')})`;
    });
}

/** bibbi's answer as markdown to paste elsewhere; code is kept exactly, the rest made safe. */
export function answerAsMarkdown(text: string, papers: PaperIndex): string {
  return text.split(CODE).map((part, i) => (i % 2 === 1 ? part : safeProse(part, papers))).join('');
}
