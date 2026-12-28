// Dialogs and toolbars share their look: tab strips use the shared tabs colours, and outline buttons
// have no fill of their own (on a dialog's card surface, the page-coloured fill showed as a block).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(f) && !/\.test\./.test(f) ? [p] : [];
});

describe('ui consistency', () => {
  it('no tab strip overrides the shared tabs colours', () => {
    const offenders = files('src').flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/<TabsList[^>]*className=[^>]*>/g)]
        .filter(([tag]) => /\bbg-\[#|dark:bg-|\bbg-muted\/|\bbg-(?:card|background|black|white)\b/.test(tag))
        .map(() => f));
    expect(offenders).toEqual([]);
  });

  it('outline buttons have a border and no fill', () => {
    const outline = readFileSync('src/components/ui/button.tsx', 'utf8').match(/outline: "([^"]+)"/)?.[1] ?? '';
    expect(outline).toContain('border');
    expect(outline).toContain('bg-transparent');
    expect(outline).not.toMatch(/\bbg-background\b/);
  });

  it("the add dialog's scrolling tabs keep the scrollbar off the inputs", () => {
    const src = readFileSync('src/components/publications/AddImportDialog.tsx', 'utf8');
    const scrolling = [...src.matchAll(/<TabsContent value="(doi|bibtex|manual)" className="([^"]+)"/g)];
    expect(scrolling).toHaveLength(3);
    for (const [, tab, cls] of scrolling) expect(cls, tab).toMatch(/\[scrollbar-gutter:stable\]/);
  });
  it('the list starts close under the keyboard hints: less padding above it than at its sides', () => {
    const list = readFileSync('src/components/publications/PublicationList.tsx', 'utf8');
    expect(list).toMatch(/ref=\{listContainerRef\}\s+className="[^"]*lg:p-8 lg:pt-3/);
  });
});
