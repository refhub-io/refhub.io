import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// CONTRIBUTING.md → "Engineering rules": checks that keep one source of truth.
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
});
const source = files(join(process.cwd(), 'src')).map((path) => ({ path: path.slice(process.cwd().length + 1), text: readFileSync(path, 'utf8') }));

describe('one source of truth', () => {
  it("bibbi's [[item:…]] citation pattern is defined once, in src/lib/citations.ts", () => {
    const defining = source.filter((f) => /\/\\\[\\\[item:/.test(f.text)).map((f) => f.path);
    expect(defining).toEqual(['src/lib/citations.ts']);
  });

  it('jsonb crosses to and from the database through src/lib/json.ts, not ad-hoc casts', () => {
    const casting = source
      .filter((f) => f.path.startsWith('src/lib/') || f.path.startsWith('src/hooks/') || f.path.startsWith('src/components/bibbi/'))
      .filter((f) => f.path !== 'src/lib/json.ts' && /as unknown as/.test(f.text))
      .map((f) => f.path);
    expect(casting).toEqual([]);
  });

  it("the app's own pictures go through ProgressiveImage (blurred placeholder, held shape, responsive sizes)", () => {
    // OpenGraphPreview is screenshotted at build time for link cards: it must render at once.
    const raw = source
      .filter((f) => f.path !== 'src/components/ui/ProgressiveImage.tsx' && f.path !== 'src/pages/OpenGraphPreview.tsx')
      .filter((f) => /<img[^>]*src=(\{?["'`]|\{[^}]*["'`])\/assets\//.test(f.text.replace(/\n\s*/g, ' ')))
      .map((f) => f.path);
    expect(raw).toEqual([]);
  });

  it('a person without a picture gets the generated face (ProfileAvatar), the same everywhere, not initials', () => {
    const initials = source
      .filter((f) => f.path !== 'src/components/ui/avatar.tsx')
      .filter((f) => /AvatarFallback|getInitials/.test(f.text))
      .map((f) => f.path);
    expect(initials).toEqual([]);
  });
});
