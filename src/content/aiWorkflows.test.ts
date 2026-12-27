import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resources } from '@/config/resources';

// The ai workflows guide (help overlay) follows refhub-skill's and refhub-paper-drafter's READMEs:
// Claude Code, Codex, Pi and OpenCode get their own install, everything else the generic setup.
const guide = readFileSync(join(process.cwd(), 'src/content/ai-workflows.md'), 'utf8');
const section = (heading: string) => guide.slice(guide.indexOf(heading), guide.indexOf('\n## ', guide.indexOf(heading) + 1));

describe('the ai workflows guide', () => {
  it('installs the skill in claude code, codex, pi and opencode, then other harnesses', () => {
    const install = section('### 4. install the refhub skill');
    const order = ['**claude code**', '**codex**', '**pi**', '**opencode**', '**other harnesses**'].map((h) => install.indexOf(h));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(install).not.toMatch(/\*\*(gemini|cursor|windsurf)/i);
    expect(install).toMatch(/open a pull request/);
  });

  it('names the /refhub command, and $refhub for codex', () => {
    expect(guide).toContain('/refhub <what to do>');
    expect(guide).toContain('/refhub paper');
    expect(guide).toContain('$refhub');
  });

  it('installs the paper drafter beyond claude code', () => {
    const paper = section('## use case: write my section / paper');
    expect(paper).toContain('pi install git:github.com/refhub-io/refhub-paper-drafter');
    expect(paper).toContain('/refhub paper');
  });
});

describe('chat apps (claude.ai, chatgpt)', () => {
  it('connect through the mcp server, with the guide linked and no key to copy', () => {
    const chat = section('## chat apps: claude.ai and chatgpt');
    expect(chat).toContain('https://refhub-api.netlify.app/mcp');
    expect(chat).toContain('/guides/chat-apps');
    expect(chat).toMatch(/manage vaults/);
    expect(chat).toMatch(/connected_apps/);
  });

  it('come before the key and cli setup, which chat apps do not need', () => {
    expect(guide.indexOf('## chat apps: claude.ai and chatgpt')).toBeLessThan(guide.indexOf('## setup'));
  });
});

describe('resources', () => {
  it('says the api is also the mcp server for chat apps', () => {
    expect(resources.find((r) => r.name === 'refhub-api')?.description).toMatch(/mcp/i);
  });

  it('describes refhub-skill as the agent skill it is, not an mcp server', () => {
    const skill = resources.find((r) => r.name === 'refhub-skill');
    expect(skill?.description).not.toMatch(/mcp/i);
  });
});
