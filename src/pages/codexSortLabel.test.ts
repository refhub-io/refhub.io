// SelectTrigger line-clamps its direct child spans ([&>span]:line-clamp-1), which sets display and
// overrides `hidden`: a label meant to show only on large screens has to sit one span deeper.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('responsive select labels', () => {
  it("the codex topic page's sort label hides on small screens (nested one span down)", () => {
    const page = readFileSync('src/pages/CodexTopic.tsx', 'utf8');
    expect(page).toMatch(/<span><span className="hidden lg:inline"><SelectValue \/><\/span><\/span>/);
  });
});
