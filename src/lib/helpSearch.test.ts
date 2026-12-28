import { describe, expect, it } from 'vitest';
import { buildHelpIndex, highlightParts, searchHelp } from './helpSearch';

const content = {
  guide: '# refhub guide\n\n## sharing and access\n\ninvite people to a vault from its settings.\n\n## export\n\nbibtex for every paper.',
  faq: '## vaults and sharing\n\n### how do i share a vault?\n\nopen the vault settings and invite people.\n\n### can i fork a vault?\n\nyes, from its public page.',
  aiWorkflows: '## the stack\n\nthe api, the cli and the skill.\n\n## chat apps: claude.ai and chatgpt\n\nconnect refhub to claude.',
};
const index = buildHelpIndex(content);

describe('searchHelp', () => {
  it('finds the faq answer and the guide section for "share", the faq first', () => {
    const hits = searchHelp(index, 'share');
    expect(hits.slice(0, 2).map((h) => [h.source, h.sectionId])).toEqual([['faq', 'how-do-i-share-a-vault'], ['guide', 'sharing-and-access']]);
    expect(hits[0].tab).toBe('faq');
  });

  it('finds shortcuts by their keys', () => {
    expect(searchHelp(index, 'ctrl k').some((h) => h.source === 'shortcut' && /focus search/i.test(h.title))).toBe(true);
  });

  it('finds the step-by-step guides, linking to their page', () => {
    const hit = searchHelp(index, 'zotero').find((h) => h.source === 'step-by-step guide');
    expect(hit).toMatchObject({ tab: 'guides', href: '/guides/from-zotero' });
  });

  it('needs every word, in any order, and ranks title matches first', () => {
    expect(searchHelp(index, 'vault share').map((h) => h.sectionId)[0]).toBe('how-do-i-share-a-vault');
    expect(searchHelp(index, 'share bibtex')).toEqual([]);
    const fork = searchHelp(index, 'fork');
    expect(fork[0].sectionId).toBe('can-i-fork-a-vault');
  });

  it('nothing for an empty or one-letter query', () => {
    expect(searchHelp(index, '')).toEqual([]);
    expect(searchHelp(index, ' a ')).toEqual([]);
  });

  it('shows a snippet around the match', () => {
    const hit = searchHelp(index, 'invite')[0];
    expect(hit.snippet.toLowerCase()).toContain('invite');
    expect(hit.snippet.length).toBeLessThanOrEqual(130);
  });
});

describe('highlightParts', () => {
  const marked = (text: string, query: string) =>
    highlightParts(text, query).filter((p) => p.match).map((p) => p.text);

  it('marks what was typed at the start of a word', () => {
    expect(marked('share a vault with your group', 'vau')).toEqual(['vau']);
  });

  it('marks a whole word the search matched by its stem', () => {
    expect(marked('how to share a vault', 'sharing')).toEqual(['share']);
  });

  it('every query word, any case, and keeps the text whole', () => {
    const parts = highlightParts('Share a Vault', 'vault share');
    expect(parts.map((p) => p.text).join('')).toBe('Share a Vault');
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(['Share', 'Vault']);
  });

  it('nothing marked for a one-letter query, or inside words', () => {
    expect(marked('a vault', 'a')).toEqual([]);
    expect(marked('unvaulted', 'vault')).toEqual([]);
  });
});
