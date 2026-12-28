// Search across the help center: shortcuts, the guide, the faq, ai workflows and the step-by-step
// guides, all local content searched in the browser. Every query word must appear (as a word stem, so
// "share" finds "sharing"); answers whose title matches rank first, then by source.
import { SHORTCUT_HELP } from '@/lib/keyboard';
import { guides } from '@/lib/guides';
import { markdownSections } from '@/lib/helpSections';

import type { HelpTab } from '@/lib/helpTabs';

export type { HelpTab };
export type HelpSource = 'faq' | 'guide' | 'step-by-step guide' | 'ai workflows' | 'shortcut';

export interface HelpHit {
  tab: HelpTab;
  sectionId?: string;
  href?: string;
  title: string;
  snippet: string;
  source: HelpSource;
}

export interface HelpEntry extends Omit<HelpHit, 'snippet'> {
  text: string;
  titleStems: string[];
  textStems: string[];
}

const SOURCE_ORDER: HelpSource[] = ['faq', 'guide', 'step-by-step guide', 'ai workflows', 'shortcut'];
const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const stem = (w: string) => (w.length > 4 ? w.replace(/(ing|ed|es|s|e)$/, '') : w);
const stems = (s: string) => words(s).map(stem);

function entry(hit: Omit<HelpHit, 'snippet'>, text: string): HelpEntry {
  return { ...hit, text, titleStems: stems(hit.title), textStems: stems(text) };
}

export function buildHelpIndex(content: { guide: string; faq: string; aiWorkflows: string }): HelpEntry[] {
  const fromMarkdown = (markdown: string, tab: HelpTab, source: HelpSource, level?: 2 | 3) =>
    markdownSections(markdown)
      .filter((s) => !level || s.level === level)
      .map((s) => entry({ tab, sectionId: s.id, title: s.title, source }, s.text));
  // Shortcuts are stored as Meta+K and shown as Ctrl+K or ⌘K by platform: searchable as either.
  const keys = (combo: string) => `${combo} ${combo.replace(/Meta/g, 'Ctrl')} ${combo.replace(/Meta/g, 'Cmd')}`;
  return [
    // the faq's questions (h3); its topics (h2) only group them
    ...fromMarkdown(content.faq, 'faq', 'faq', 3),
    ...fromMarkdown(content.guide, 'guide', 'guide'),
    ...guides.map((g) => entry({ tab: 'guides', href: `/guides/${g.slug}`, title: g.title, source: 'step-by-step guide' }, g.summary)),
    ...fromMarkdown(content.aiWorkflows, 'ai-workflows', 'ai workflows'),
    ...SHORTCUT_HELP.flatMap((group) => group.shortcuts.map((s) =>
      entry({ tab: 'keyboard', title: s.description, source: 'shortcut' }, `${keys(s.combo)} ${group.label}`))),
  ];
}

const has = (list: string[], q: string) => list.some((w) => w.startsWith(q));

function snippet(text: string, query: string[]): string {
  const lower = text.toLowerCase();
  const at = Math.max(0, query.map((q) => lower.indexOf(q)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0);
  const start = Math.max(0, at - 40);
  const cut = text.slice(start, start + 120).trim();
  return `${start > 0 ? '…' : ''}${cut}${start + 120 < text.length ? '…' : ''}`;
}

export function searchHelp(index: HelpEntry[], query: string, limit = 20): HelpHit[] {
  const q = words(query).filter((w) => w.length >= 2).map(stem);
  if (!q.length) return [];
  return index
    .filter((e) => q.every((w) => has(e.titleStems, w) || has(e.textStems, w)))
    .map((e) => ({ e, titleScore: q.filter((w) => has(e.titleStems, w)).length }))
    .sort((a, b) => b.titleScore - a.titleScore || SOURCE_ORDER.indexOf(a.e.source) - SOURCE_ORDER.indexOf(b.e.source))
    .slice(0, limit)
    .map(({ e }) => ({ tab: e.tab, sectionId: e.sectionId, href: e.href, title: e.title, source: e.source, snippet: snippet(e.text, q) }));
}

/**
 * A result's text split for showing what matched: what was typed, at the start of a word ("vau" in
 * "vault"), or the whole word when it matched by its stem ("share" for "sharing"). Pieces join back
 * to the text unchanged.
 */
export function highlightParts(text: string, query: string): { text: string; match: boolean }[] {
  const q = words(query).filter((w) => w.length >= 2);
  const parts: { text: string; match: boolean }[] = [];
  const push = (t: string, match: boolean) => {
    if (!t) return;
    const last = parts[parts.length - 1];
    if (last && last.match === match) last.text += t;
    else parts.push({ text: t, match });
  };
  let at = 0;
  for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const word = m[0];
    const lower = word.toLowerCase();
    const typed = q.filter((w) => lower.startsWith(w)).sort((a, b) => b.length - a.length)[0];
    const length = typed ? typed.length : q.some((w) => stem(lower).startsWith(stem(w))) ? word.length : 0;
    if (!length) continue;
    push(text.slice(at, m.index), false);
    push(word.slice(0, length), true);
    at = m.index! + length;
  }
  push(text.slice(at), false);
  return parts;
}
