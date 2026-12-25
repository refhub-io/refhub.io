import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GUIDE_CATEGORIES, guideBySlug, guideImageSrc, guides, guidesByCategory } from './guides';

const contentDir = join(process.cwd(), 'src/content/guides');

describe('guides content', () => {
  it('loads every guide file, each under its own slug', () => {
    const files = readdirSync(contentDir).filter((f) => f.endsWith('.json') && f !== 'categories.json');
    expect(guides.map((g) => `${g.slug}.json`).sort()).toEqual(files.sort());
    expect(new Set(guides.map((g) => g.slug)).size).toBe(guides.length);
    // slugs become file paths when the guides are prerendered (scripts/prerender.mjs)
    for (const guide of guides) expect(guide.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });

  it('puts every guide in a known category, and no category is empty', () => {
    const ids = GUIDE_CATEGORIES.map((c) => c.id);
    for (const guide of guides) expect(ids).toContain(guide.category);
    for (const group of guidesByCategory()) expect(group.guides.length).toBeGreaterThan(0);
  });

  it('has a light and a dark screenshot for every step that shows one', () => {
    for (const guide of guides) {
      for (const section of guide.sections) {
        for (const step of section.steps) {
          if (!step.image) continue;
          for (const theme of ['light', 'dark'] as const) {
            expect(existsSync(join(process.cwd(), 'public', guideImageSrc(guide.slug, step.image, theme))), `${guide.slug}/${step.image}-${theme}`).toBe(true);
          }
        }
      }
    }
  });

  it('keeps ui copy lowercase: titles, sections, step titles and facts', () => {
    for (const guide of guides) {
      const chrome = [guide.title, ...guide.facts, ...guide.sections.flatMap((s) => [s.title, ...s.steps.map((st) => st.title)])];
      for (const line of chrome) expect(line, `${guide.slug}: ${line}`).toBe(line.toLowerCase());
    }
  });

  it('orders guides within a category, and finds them by slug', () => {
    const [first] = guidesByCategory();
    expect(first.category.id).toBe('start-here');
    expect(first.guides[0].slug).toBe('first-vault');
    expect(guideBySlug('from-zotero')?.title).toBe('from zotero to refhub');
    expect(guideBySlug('nope')).toBeUndefined();
  });

  it('builds screenshot addresses under /assets/guides', () => {
    expect(guideImageSrc('inbox', '01-inbox', 'dark')).toBe('/assets/guides/inbox/01-inbox-dark.webp');
  });
});
