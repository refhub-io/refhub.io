import type { BibbiMessage } from '@/lib/bibbi';

export type PaperIndex = Map<string, { title: string; vaultId: string | null }>;

/** Titles and vaults of the papers bibbi's tools returned, for its citations. */
export function paperIndexFrom(messages: BibbiMessage[]): PaperIndex {
  const index: PaperIndex = new Map();
  const vaultOfCall = new Map<string, string | null>();
  for (const m of messages) {
    for (const call of m.tool_calls ?? []) {
      try { vaultOfCall.set(call.id, (JSON.parse(call.arguments) as { vault_id?: string }).vault_id ?? null); } catch { vaultOfCall.set(call.id, null); }
    }
    if (m.role !== 'tool' || !m.tool_call_id) continue;
    let result: { papers?: { id?: string; title?: string }[]; id?: string; title?: string; vault_id?: string } | null = null;
    try { result = JSON.parse(m.content); } catch { continue; }
    const vaultId = vaultOfCall.get(m.tool_call_id) ?? null;
    for (const p of result?.papers ?? []) if (p.id && p.title) index.set(p.id, { title: p.title, vaultId });
    if (m.tool_name === 'get_paper' && result?.id && result.title) index.set(result.id, { title: result.title, vaultId: result.vault_id ?? vaultId });
  }
  return index;
}
