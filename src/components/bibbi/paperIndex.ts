import type { BibbiMessage } from '@/lib/bibbi';

export interface IndexedPaper {
  title: string;
  vaultId: string | null;
  authors: string[];
  year: number | null;
  venue: string | null;
  doi: string | null;
  abstract: string | null;
}

export type PaperIndex = Map<string, IndexedPaper>;

type ToolPaper = {
  id?: string; title?: string; vault_id?: string; authors?: unknown; year?: unknown;
  venue?: unknown; journal?: unknown; booktitle?: unknown; doi?: unknown; abstract?: unknown;
};

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null);
const authorsOf = (value: unknown): string[] => (Array.isArray(value) ? value : [])
  .map((a) => (typeof a === 'string' ? a : text((a as { name?: unknown } | null)?.name)))
  .filter((a): a is string => Boolean(a));

function details(p: ToolPaper, vaultId: string | null): IndexedPaper {
  return {
    title: p.title as string,
    vaultId,
    authors: authorsOf(p.authors),
    year: typeof p.year === 'number' ? p.year : null,
    venue: text(p.venue) ?? text(p.journal) ?? text(p.booktitle),
    doi: text(p.doi),
    abstract: text(p.abstract),
  };
}

/** What bibbi's tools returned about each paper (title, vault, authors, year, venue, DOI, abstract), for its citations. */
export function paperIndexFrom(messages: BibbiMessage[]): PaperIndex {
  const index: PaperIndex = new Map();
  const vaultOfCall = new Map<string, string | null>();
  for (const m of messages) {
    for (const call of m.tool_calls ?? []) {
      try { vaultOfCall.set(call.id, (JSON.parse(call.arguments) as { vault_id?: string }).vault_id ?? null); } catch { vaultOfCall.set(call.id, null); }
    }
    if (m.role !== 'tool' || !m.tool_call_id) continue;
    let result: (ToolPaper & { papers?: ToolPaper[] }) | null = null;
    try { result = JSON.parse(m.content); } catch { continue; }
    const vaultId = vaultOfCall.get(m.tool_call_id) ?? null;
    for (const p of result?.papers ?? []) if (p.id && p.title) index.set(p.id, details(p, vaultId));
    if (m.tool_name === 'get_paper' && result?.id && result.title) index.set(result.id, details(result, result.vault_id ?? vaultId));
  }
  return index;
}
