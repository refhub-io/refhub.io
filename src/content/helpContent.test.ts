// The help center's content: its links point at sections that exist, and it covers what refhub does.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { markdownSections } from '@/lib/helpSections';
import { GUIDE_LINKS, HELP_POPULAR } from '@/config/helpPopular';
import { guides } from '@/lib/guides';

const read = (f: string) => readFileSync(`src/content/${f}`, 'utf8');
const guide = read('help-guide.md');
const faq = read('faq.md');
const ai = read('ai-workflows.md');
const ids = (md: string) => markdownSections(md).map((s) => s.id);

describe('help center links', () => {
  it('every "step-by-step guide →" link sits under a section that exists, and goes to a guide that exists', () => {
    const sectionIds = [...ids(guide), ...ids(ai)];
    for (const [id, slug] of Object.entries(GUIDE_LINKS)) {
      expect(sectionIds, `section ${id}`).toContain(id);
      expect(guides.map((g) => g.slug), `guide ${slug}`).toContain(slug);
    }
  });

  it("every popular answer points at a faq question or a guide that exists", () => {
    for (const item of HELP_POPULAR) {
      if (item.href) expect(guides.map((g) => `/guides/${g.slug}`)).toContain(item.href);
      else expect(ids(faq), item.label).toContain(item.sectionId);
    }
  });
});

describe('the guide', () => {
  it('covers the features people ask about', () => {
    const titles = markdownSections(guide).filter((s) => s.level === 2).map((s) => s.title);
    for (const t of ['getting around', 'bibbi, the research assistant', 'reading and organising papers', 'favorites, forks and sync', 'notifications and activity', 'chat apps and agents']) {
      expect(titles).toContain(t);
    }
    expect(guide).toMatch(/reading state/);
    expect(guide).toMatch(/update_available/);
  });
});

describe('the faq', () => {
  const sections = markdownSections(faq);
  const topics = sections.filter((s) => s.level === 2).map((s) => s.title);
  const questions = sections.filter((s) => s.level === 3);

  it('groups its answers by topic', () => {
    expect(topics).toEqual(['getting started', 'papers', 'vaults and sharing', 'discovery and the inbox', 'bibbi', 'apps, agents and integrations', 'privacy and your data']);
  });

  it('has about 25 answers, each with a real answer and asked as a question', () => {
    expect(questions.length).toBeGreaterThanOrEqual(25);
    for (const q of questions) {
      expect(q.title, q.title).toMatch(/\?$/);
      expect(q.text.length, q.title).toBeGreaterThan(60);
    }
  });

  it('is lowercase, like the rest of the ui', () => {
    for (const q of questions) expect(q.title, q.title).toBe(q.title.toLowerCase());
  });
});

describe('ai workflows', () => {
  it('says which tool fits which job: bibbi, chat apps or a coding agent', () => {
    expect(markdownSections(ai).map((s) => s.title)).toContain('which one when');
  });
});
