import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Found by a Lighthouse sweep of every view (2026-12-25). These are guards on the page source:
// the pages are too wired to the database to render whole in a unit test.
const src = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('page structure for assistive technology', () => {
  // The app shell (#511) draws the one main landmark, signed in or out; the pages inside it don't
  // draw another (a <main> inside <main> confuses screen readers).
  it('the app shell marks the page content as the main landmark, signed in and signed out', () => {
    // signed out in AppShell, signed in in its lazily loaded SignedInShell: one each
    expect(src('src/components/layout/AppShell.tsx').match(/<main[\s>]/g)?.length).toBe(1);
    expect(src('src/components/layout/SignedInShell.tsx').match(/<main[\s>]/g)?.length).toBe(1);
  });

  it.each(['Dashboard', 'VaultDetail', 'PublicVaultSimple', 'CodexTopic', 'TheCodex', 'Users', 'UserProfile', 'Inbox', 'Activity', 'BibbiChat', 'SmartCollections', 'SmartCollectionDetail'])(
    'src/pages/%s.tsx, inside the shell, draws no main landmark of its own',
    (page) => {
      expect(src(`src/pages/${page}.tsx`)).not.toMatch(/<main[\s>]/);
    },
  );

  it('the researchers grid has a heading between the page title and the card names', () => {
    expect(src('src/pages/Users.tsx')).toContain('<h2 className="sr-only">researchers</h2>');
  });
});

describe('the public vault page keeps still while it loads (layout shift on phones)', () => {
  const page = src('src/pages/PublicVaultSimple.tsx');

  it('signed out, the loading screen shows the same top bar as the loaded page', () => {
    expect(page.match(/<PublicVaultTopBar \/>/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('on phones the "last updated" line has its own row from the start, so a longer name cannot wrap it later', () => {
    expect(page).toMatch(/<span className="flex w-full min-w-0 items-center gap-1 text-xs text-muted-foreground font-mono sm:w-auto">/);
  });
});

describe('small text keeps readable contrast', () => {
  it.each(['src/components/codex/TopicSummaryPanel.tsx', 'src/components/codex/MatchProvenanceList.tsx'])(
    '%s does not fade its labels further than the muted text colour',
    (path) => {
      expect(src(path)).not.toContain('text-muted-foreground/60');
    },
  );

  it('the sidebar\'s "preview" pill is not faded', () => {
    expect(src('src/components/layout/Sidebar.tsx')).not.toMatch(/text-\[10px\] leading-4 opacity-70">preview/);
  });
});

describe('the codex topic page keeps still while it loads (layout shift on phones)', () => {
  it('the related-via-citation section waits for the main list, so the list filling in cannot push it down', () => {
    expect(src('src/pages/CodexTopic.tsx')).toContain('{directList.loaded && (summary?.relatedTotal ?? 0) > 0 && (');
  });
});
