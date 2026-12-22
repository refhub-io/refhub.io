import { useState } from 'react';
import { Users } from 'lucide-react';
import { Button } from '@/components/ui/button';

const storageKey = (vaultId: string) => `bibbi-shared-notice:${vaultId}`;

function seen(vaultId: string): boolean {
  try { return localStorage.getItem(storageKey(vaultId)) === '1'; } catch { return false; }
}

/**
 * Said once per shared vault (refhub-io/refhub.io#447): the owner allowed bibbi here, and what the
 * member asks goes to their own model provider. Dismissed for good, per vault, on this device.
 */
export function SharedVaultNotice({ vaultId, vaultName }: { vaultId: string; vaultName: string }) {
  const [hidden, setHidden] = useState(() => seen(vaultId));
  if (hidden) return null;
  const dismiss = () => {
    try { localStorage.setItem(storageKey(vaultId), '1'); } catch { /* private mode: hide for now only */ }
    setHidden(true);
  };
  return (
    <div role="note" className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs leading-5 text-muted-foreground">
      <Users aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 font-mono">// {vaultName} is shared with you: its owner allowed bibbi here. what you ask goes to your own AI provider.</p>
      <Button type="button" variant="ghost" size="sm" className="h-7 px-2 font-mono text-xs" onClick={dismiss}>got it</Button>
    </div>
  );
}
