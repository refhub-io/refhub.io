import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/** "+ new": a chat about one of the user's own vaults, or about all of them. */
export function NewChatMenu({ vaults, onNew }: { vaults: { id: string; name: string }[]; onNew: (vaultId: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const pick = (id: string | null) => { setOpen(false); onNew(id); };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" className="gap-1 font-mono"><Plus aria-hidden="true" className="size-4" />new</Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-2">
        <p className="px-2 pb-1 font-mono text-[11px] text-muted-foreground">// new chat about</p>
        <div className="max-h-72 space-y-0.5 overflow-y-auto">
          {vaults.map((v) => (
            <Button key={v.id} variant="ghost" size="sm" className="w-full justify-start truncate font-normal" onClick={() => pick(v.id)}>{v.name}</Button>
          ))}
          <Button variant="ghost" size="sm" className="w-full justify-start font-mono text-xs text-muted-foreground" onClick={() => pick(null)}>all my vaults</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
