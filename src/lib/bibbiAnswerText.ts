import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkStringify from 'remark-stringify';
import { EXIT, SKIP, visit } from 'unist-util-visit';
import { toString } from 'mdast-util-to-string';
import type { Root, RootContent, Text } from 'mdast';
import type { PaperIndex } from '@/components/bibbi/paperIndex';
import { getValidHttpUrl } from '@/lib/safeUrl';
import { replaceCiteIdsInLatexBlocks } from '@/lib/bibbiCiteKeys';

const CITATION = /\[\[item:([0-9a-zA-Z-]+)(?:\|([^\]]{1,40}))?\]\]/g;

const citationsAsText = (value: string, papers: PaperIndex) => value.replace(CITATION, (_m, id: string, where?: string) => {
  const paper = papers.get(id);
  const parts = paper ? [paper.title, paper.year ? String(paper.year) : null] : ['paper'];
  if (where) parts.push(where);
  return `(${parts.filter(Boolean).join(', ')})`;
});

const text = (value: string): Text => ({ type: 'text', value });
/** A link a pasted copy may keep: http(s), or an email address (GFM turns plain addresses into mailto links). */
const keepsUrl = (url: string) => Boolean(getValidHttpUrl(url)) || /^mailto:[^\s<>()]+$/i.test(url);
/** Every ASCII punctuation mark backslash-escaped: CommonMark then reads it all as plain text. */
const escapeAll = (value: string) => value.replace(/[!-/:-@[-`{-~]/g, (c) => `\\${c}`);
const FLOW = new Set(['root', 'blockquote', 'listItem', 'footnoteDefinition']);

/**
 * bibbi's answer as markdown to paste elsewhere, under the chat's own rules (BibbiMarkdown), so a
 * pasted copy can't do what the chat never shows. It's parsed with the parser the chat uses, the
 * tree changed, and written back out, so no trick of escaping or nesting gets past it:
 * - images become their alt text in brackets;
 * - links keep only http(s) targets (else just their text), and other link definitions go;
 * - raw HTML becomes plain text;
 * - [[item:…]] citations become "(Title, year, p.N)", written as text so the title's markdown is escaped.
 * Code blocks and code spans stay exactly as written.
 */
export function answerAsMarkdown(markdown: string, papers: PaperIndex): string {
  const processor = unified().use(remarkParse).use(remarkGfm).use(remarkStringify, { bullet: '-', emphasis: '*', fences: true });
  // In latex blocks a \cite{<paper id>} copies as the bibkey, as it shows in the chat.
  const withKeys = replaceCiteIdsInLatexBlocks(markdown, (id) => papers.get(id)?.bibkey ?? undefined);
  const tree = processor.parse(citationsMarker(withKeys)) as Root;
  visit(tree, (node, index, parent) => {
    if (!parent || index === undefined) return;
    const replace = (nodes: RootContent[]): [typeof SKIP, number] => { (parent.children as RootContent[]).splice(index, 1, ...nodes); return [SKIP, index]; };
    switch (node.type) {
      case 'image':
      case 'imageReference':
        return replace([text(`[${node.alt || 'image'}]`)]);
      case 'html':
        // As a block (under root, a quote or a list item) it must become a paragraph, or the
        // writer puts the text back unescaped and it's read as markdown again.
        return replace([FLOW.has(parent.type) ? { type: 'paragraph', children: [text(node.value)] } : text(node.value)]);
      case 'definition':
        return keepsUrl(node.url) ? undefined : replace([]);
      case 'link':
        return keepsUrl(node.url) ? undefined : replace(node.children);
      case 'text':
        node.value = citationsAsText(unmark(node.value), papers);
        return undefined;
      default:
        return undefined;
    }
  });
  const out = processor.stringify(tree).replace(/\n+$/, '');
  // Belt and braces: read the copy back, and if anything a viewer would act on survived (some
  // parser quirk), copy the plain text with every punctuation mark escaped, which fails closed.
  if (!actsOn(processor.parse(out) as Root)) return out;
  return escapeAll(toString(tree));
}

function actsOn(tree: Root): boolean {
  let found = false;
  visit(tree, (node) => {
    if (node.type === 'image' || node.type === 'imageReference' || node.type === 'html') found = true;
    if ((node.type === 'link' || node.type === 'definition') && !keepsUrl(node.url)) found = true;
    return found ? EXIT : undefined;
  });
  return found;
}

// A citation's brackets would be read as link syntax; a private marker keeps it one text run.
const MARK_OPEN = '\u{E000}';
const MARK_CLOSE = '\u{E001}';
function citationsMarker(markdown: string): string {
  return markdown.replace(CITATION, (whole) => `${MARK_OPEN}${whole.slice(2, -2)}${MARK_CLOSE}`);
}
function unmark(value: string): string {
  return value.replace(new RegExp(`${MARK_OPEN}([^${MARK_CLOSE}]*)${MARK_CLOSE}`, 'gu'), '[[$1]]');
}

/** For tests: the fallback's escaping. */
export const escapeAllForTest = escapeAll;
