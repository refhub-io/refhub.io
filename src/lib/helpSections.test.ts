import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { render } from '@testing-library/react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { markdownSections } from './helpSections';

const sample = [
  '# refhub guide', '', 'intro', '',
  '## sharing and access', '', 'share a **vault** with `people`.', '',
  '### how do i share a vault?', '', 'open [vault settings](/x) and invite.', '',
  '```', '## not a heading', '```', '',
  '## sharing and access', '', 'again.',
].join('\n');

describe('markdownSections', () => {
  it("gives each h2 and h3 the id the rendered page gives it (rehype-slug)", () => {
    const { container } = render(createElement(MarkdownRenderer, null, sample));
    const rendered = [...container.querySelectorAll('h2, h3')].map((h) => h.id);
    expect(markdownSections(sample).map((s) => s.id)).toEqual(rendered);
    expect(rendered).toEqual(['sharing-and-access', 'how-do-i-share-a-vault', 'sharing-and-access-1']);
  });

  it("keeps each section's own text without markdown syntax", () => {
    const [sharing, question] = markdownSections(sample);
    expect(sharing.text).toContain('share a vault with people.');
    expect(question.text).toContain('open vault settings and invite.');
  });

  it('nests an h3 under the h2 before it, and ignores headings in code blocks', () => {
    const sections = markdownSections(sample);
    expect(sections).toHaveLength(3);
    expect(sections[1]).toMatchObject({ level: 3, parentId: 'sharing-and-access' });
  });
});
