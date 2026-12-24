import type { BibbiMessage } from '@/lib/bibbi';
import type { PaperIndex } from './paperIndex';

/** One tool call bibbi made, labelled for people: what it did, to which paper, and how it went. */
export interface ToolStep {
  callId: string;
  /** The assistant message that made the call: where "jump" scrolls to. */
  messageId: string;
  name: string;
  verb: string;
  paperId: string | null;
  detail: string | null;
  /** not_run: no result, and bibbi isn't running tools (stopped, or an error cut the round short). */
  status: 'running' | 'done' | 'failed' | 'not_run';
  error: string | null;
}

type Args = Record<string, unknown>;
type Result = Record<string, unknown> | null;

const VERBS: Record<string, string> = {
  list_vaults: 'listing_vaults', search_papers: 'searching_papers', get_paper: 'reading_paper',
  list_tags: 'listing_tags', list_relations: 'mapping_relations', list_sections: 'reading_sections',
  find_papers: 'finding_papers', pdf_outline: 'opening_pdf', read_pdf: 'reading_pdf', paper_references: 'reading_references',
};

const parse = (json: string): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(json);
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch { return null; }
};
const str = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
const cut = (value: string, n: number) => (value.length > n ? `${value.slice(0, n - 1)}…` : value);
const count = (list: unknown, noun: string) => (Array.isArray(list) ? `${list.length} ${noun}${list.length === 1 ? '' : 's'}` : null);

function label(name: string, args: Args, result: Result, vaultName: string | null): { verb: string; paperId: string | null; detail: string | null } {
  const inVault = vaultName ? ` in ${vaultName}` : '';
  const paperId = str(args.item_id);
  if (name.startsWith('propose_')) return { verb: 'proposing', paperId: null, detail: name.slice('propose_'.length).replace(/_/g, ' ') };
  switch (name) {
    case 'search_papers': {
      const q = str(args.q);
      const found = count(result?.papers, 'paper');
      const what = q ? `"${cut(q, 40)}"${inVault}` : vaultName;
      return { verb: q ? 'searching_papers' : 'listing_papers', paperId: null, detail: [what, found].filter(Boolean).join(' → ') || null };
    }
    case 'find_papers': {
      const q = str(args.query);
      return { verb: 'finding_papers', paperId: null, detail: [q ? `"${cut(q, 40)}"` : null, count(result?.papers, 'paper')].filter(Boolean).join(' → ') || null };
    }
    case 'read_pdf': {
      const section = str(args.section_id);
      const from = Number(args.from_page);
      const pages = from ? `pages ${from}–${Number(args.to_page) || from}` : null;
      return { verb: 'reading_pdf', paperId, detail: section ? `§ ${cut(section, 30)}` : pages };
    }
    case 'list_tags': return { verb: 'listing_tags', paperId: null, detail: [vaultName, count(result?.tags, 'tag')].filter(Boolean).join(' → ') || null };
    default: return { verb: VERBS[name] ?? name, paperId, detail: paperId ? null : vaultName };
  }
}

/**
 * Every tool call in the chat, in order, labelled from its name, its arguments, its stored result
 * and what bibbi has read about each paper. A call without a stored result yet is done if it
 * finished this round (finishedIds), else still running while tools run, and not run after.
 */
export function toolStepsFrom(
  messages: BibbiMessage[],
  finishedIds: ReadonlySet<string>,
  papers: PaperIndex,
  vaults?: ReadonlyMap<string, { name: string }>,
  toolsRunning = true,
): ToolStep[] {
  const results = new Map<string, string>();
  for (const m of messages) if (m.role === 'tool' && m.tool_call_id) results.set(m.tool_call_id, m.content);
  const steps: ToolStep[] = [];
  for (const m of messages) {
    if (m.role !== 'assistant') continue;
    for (const call of m.tool_calls ?? []) {
      const args = parse(call.arguments) ?? {};
      const stored = results.get(call.id);
      const result = stored === undefined ? null : parse(stored);
      const vaultId = str(args.vault_id) ?? (str(args.item_id) ? papers.get(String(args.item_id))?.vaultId ?? null : null);
      const vaultName = vaultId ? vaults?.get(vaultId)?.name ?? null : null;
      const { verb, paperId, detail } = label(call.name, args, result, vaultName);
      const error = result && typeof result.error === 'string' ? (str(result.message) ?? result.error.replace(/_/g, ' ')) : null;
      const status = error ? 'failed' : stored !== undefined || finishedIds.has(call.id) ? 'done' : toolsRunning ? 'running' : 'not_run';
      steps.push({ callId: call.id, messageId: m.id, name: call.name, verb, paperId, detail, status, error });
    }
  }
  return steps;
}
