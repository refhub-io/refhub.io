// The help center's markdown, split into sections by heading: for its contents list and its search.
// Ids come from the same slugger rehype-slug uses on the rendered page, in document order (h1 and
// repeated titles included), so a section's id is the id of its rendered heading.
import GithubSlugger from 'github-slugger';

export interface HelpSection {
  id: string;
  title: string;
  level: 2 | 3;
  /** The section's own body, without markdown syntax. */
  text: string;
  /** The section's own body as markdown, to render it. */
  markdown: string;
  parentId?: string;
}

const plain = (markdown: string) => markdown
  .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/<[^>]+>/g, '')
  // emphasis markers only: ** * ~~ ` anywhere, and _ / __ only around words (snake_case stays)
  .replace(/(^|[^\p{L}\p{N}])(__|_)(?=\S)([^]*?\S)\2(?![\p{L}\p{N}])/gu, '$1$3')
  .replace(/[*`~]+/g, '')
  .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
  .replace(/^>\s?/gm, '')
  .replace(/\s+/g, ' ')
  .trim();

export function markdownSections(markdown: string): HelpSection[] {
  const slugger = new GithubSlugger();
  const sections: (HelpSection & { body: string[] })[] = [];
  let inCode = false;
  let parentId: string | undefined;
  for (const line of markdown.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
    const heading = inCode ? null : line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const level = heading[1].length;
      const title = plain(heading[2]);
      const id = slugger.slug(title);
      if (level === 2 || level === 3) {
        if (level === 2) parentId = id;
        sections.push({ id, title, level, text: '', markdown: '', parentId: level === 3 ? parentId : undefined, body: [] });
      } else if (level === 1) {
        parentId = undefined;
      }
      continue;
    }
    sections.at(-1)?.body.push(line);
  }
  // plain text leaves code blocks out; the markdown keeps them
  return sections.map(({ body, ...section }) => {
    const markdown = body.join('\n').trim();
    return { ...section, markdown, text: plain(markdown.replace(/^\s*(```|~~~)[\s\S]*?^\s*\1.*$/gm, '')) };
  });
}
