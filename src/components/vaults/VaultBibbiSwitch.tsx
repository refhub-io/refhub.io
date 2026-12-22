import { useId } from 'react';
import { BrandMark } from '@/components/branding/BrandMark';
import { Switch } from '@/components/ui/switch';

/**
 * The owner's switch for bibbi on a shared vault (refhub-io/refhub.io#447): off by default; when on,
 * the people the vault is shared with can chat with bibbi about it, on their own model key.
 */
export function VaultBibbiSwitch({ checked, onCheckedChange, disabled }: { checked: boolean; onCheckedChange: (checked: boolean) => void; disabled?: boolean }) {
  const labelId = useId();
  const helpId = useId();
  return (
    <div className="flex items-start gap-3 rounded-lg border border-border p-3">
      <BrandMark alt="" className="mt-0.5 size-6 shrink-0 rounded-full bg-[hsl(var(--blush,330_80%_95%))]" />
      <div className="min-w-0 flex-1">
        <p id={labelId} className="font-mono text-sm font-semibold">let members use bibbi</p>
        <p id={helpId} className="mt-1 text-xs leading-5 text-muted-foreground">
          members can chat with bibbi about this vault. what they ask, and the papers bibbi reads to answer, go to their own AI provider under their key.
        </p>
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} aria-labelledby={labelId} aria-describedby={helpId} className="mt-0.5" />
    </div>
  );
}
