import { useState } from 'react';
import { MessageSquarePlus, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ConversationSummary } from '@/lib/bibbi';

const selectClass = 'h-9 w-full rounded-md border border-input bg-background px-2 font-mono text-sm';

const daysLeft = (expiresAt: string) => Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86400000));

/** The user's chats with bibbi, each with when it's deleted, and a new chat about a vault. */
export function ConversationList({ conversations, activeId, vaults, onNew, onDelete }: {
  conversations: ConversationSummary[];
  activeId: string | null;
  vaults: { id: string; name: string }[];
  onNew: (vaultId: string | null) => void;
  onDelete: (id: string) => void;
}) {
  const [vaultId, setVaultId] = useState(vaults[0]?.id ?? '');
  const vaultName = (id: string | null) => vaults.find((v) => v.id === id)?.name ?? null;
  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <div className="space-y-2">
        <label htmlFor="bibbi-new-vault" className="font-mono text-xs text-muted-foreground">// new chat about</label>
        <select id="bibbi-new-vault" className={selectClass} value={vaultId} onChange={(e) => setVaultId(e.target.value)}>
          {vaults.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          <option value="">all my vaults</option>
        </select>
        <Button className="w-full font-mono" onClick={() => onNew(vaultId || null)}>
          <MessageSquarePlus className="mr-2 size-4" />new chat
        </Button>
      </div>
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
        {conversations.length === 0 && <li className="px-2 font-mono text-xs text-muted-foreground">// no chats yet</li>}
        {conversations.map((c) => (
          <li key={c.id} className={cn('group flex items-center gap-1 rounded-lg', c.id === activeId && 'bg-muted')}>
            <Link to={`/bibbi/chat/${c.id}`} aria-current={c.id === activeId ? 'page' : undefined} className="min-w-0 flex-1 px-2 py-1.5">
              <p className="truncate text-sm">{c.title || 'new chat'}</p>
              <p className="flex min-w-0 gap-1 font-mono text-[11px] text-muted-foreground">
                <span className="truncate">{vaultName(c.vault_id) ?? 'all_vaults'}</span>
                <span className="shrink-0">• expires_in_{daysLeft(c.expires_at)}d</span>
              </p>
            </Link>
            <Button variant="ghost" size="icon" className="size-8 shrink-0 opacity-60 hover:opacity-100" aria-label={`delete chat ${c.title || 'new chat'}`} onClick={() => onDelete(c.id)}>
              <Trash2 className="size-4" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
