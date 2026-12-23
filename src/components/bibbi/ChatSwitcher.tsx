import { useState } from 'react';
import { ChevronDown, Download, MessagesSquare, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import type { ConversationSummary } from '@/lib/bibbi';

/** A chat's title for display: a mention marker left from before the API named mentions reads @paper. */
const chatTitle = (title: string) => title.replace(/\[\[item:[0-9a-zA-Z-]+(?:\|[^\]]{1,40})?\]\]/g, '@paper') || 'new chat';

const daysLeft = (expiresAt: string) => Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86400000));

/**
 * The open chat's name, opening the list of the user's chats (vault, when each is deleted, delete),
 * and the open chat's export. Replaces a sidebar: the chat keeps the whole width.
 */
export function ChatSwitcher({ conversations, activeId, vaults, onDelete, onExport }: {
  /** null until the list has loaded. */
  conversations: ConversationSummary[] | null;
  activeId: string | null;
  vaults: { id: string; name: string }[];
  onDelete: (id: string) => void;
  onExport: (format: 'markdown' | 'json') => void;
}) {
  const [open, setOpen] = useState(false);
  const list = conversations ?? [];
  const active = list.find((c) => c.id === activeId);
  const vaultName = (id: string | null) => vaults.find((v) => v.id === id)?.name ?? 'all_vaults';
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="min-w-0 max-w-[16rem] gap-1.5 font-mono sm:max-w-xs">
          <MessagesSquare aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">{active ? chatTitle(active.title) : 'chats'}</span>
          <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(22rem,calc(100vw-2rem))] p-2">
        {activeId && (
          <div className="mb-2 flex gap-1 border-b border-border pb-2">
            <Button variant="ghost" size="sm" className="font-mono text-xs" onClick={() => { setOpen(false); onExport('markdown'); }}>
              <Download className="mr-1 size-3.5" />export markdown
            </Button>
            <Button variant="ghost" size="sm" className="font-mono text-xs" onClick={() => { setOpen(false); onExport('json'); }}>
              <Download className="mr-1 size-3.5" />export json
            </Button>
          </div>
        )}
        <p className="px-2 pb-1 font-mono text-[11px] text-muted-foreground">// chats • deleted 7 days after their last message</p>
        <ul className="max-h-80 space-y-0.5 overflow-y-auto">
          {conversations === null && <li className="px-2 py-1.5 font-mono text-xs text-muted-foreground">// loading chats...</li>}
          {conversations !== null && list.length === 0 && <li className="px-2 py-1.5 font-mono text-xs text-muted-foreground">// no chats yet</li>}
          {list.map((c) => (
            <li key={c.id} className={cn('flex items-center gap-1 rounded-lg', c.id === activeId && 'bg-muted')}>
              <Link to={`/bibbi/chat/${c.id}`} onClick={() => setOpen(false)} aria-current={c.id === activeId ? 'page' : undefined} className="min-w-0 flex-1 px-2 py-1.5">
                <p className="truncate text-sm">{chatTitle(c.title)}</p>
                <p className="flex min-w-0 font-mono text-[11px] text-muted-foreground">
                  <span className="truncate">{vaultName(c.vault_id)}</span>
                  <span className="shrink-0 whitespace-pre">{` • expires_in_${daysLeft(c.expires_at)}d`}</span>
                </p>
              </Link>
              <Button variant="ghost" size="icon" className="size-8 shrink-0 opacity-60 hover:opacity-100" aria-label={`delete chat ${chatTitle(c.title)}`} onClick={() => { setOpen(false); onDelete(c.id); }}>
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
