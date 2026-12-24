import { memo } from 'react';
import { ArrowRight } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { formatSyncValue } from '@/lib/publicationSync';

type Value = string | number | boolean | string[] | null;

/**
 * One field's change to accept or reject: its value now, an arrow, and the value it would take.
 * Used by the vault health check and by fork sync (#297). Clicking anywhere on it toggles it.
 */
export const FieldDiffRow = memo(function FieldDiffRow({
  compositeKey, label, current, incoming, checked, onToggle, note, currentLabel = 'current', incomingLabel = 'incoming',
}: {
  compositeKey: string;
  label: string;
  current: Value;
  incoming: Value;
  checked: boolean;
  /** Stable across renders, so toggling one row re-renders only that row. */
  onToggle: (compositeKey: string) => void;
  /** A line under the field's name, e.g. that the fork changed it too. */
  note?: string;
  currentLabel?: string;
  incomingLabel?: string;
}) {
  const show = (value: Value) => formatSyncValue(typeof value === 'boolean' ? String(value) : value);
  return (
    <div
      onClick={() => onToggle(compositeKey)}
      className={`rounded-lg border p-3 cursor-pointer transition-all ${
        checked ? 'bg-muted/30 border-border' : 'bg-muted/5 border-border/30 opacity-40'
      }`}
    >
      <div className="flex items-start gap-3">
        <Checkbox
          id={compositeKey}
          checked={checked}
          onCheckedChange={() => onToggle(compositeKey)}
          onClick={(e) => e.stopPropagation()}
          className="mt-0.5 shrink-0"
        />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-mono font-bold text-foreground mb-2 tracking-wide">{label}</div>
          {note && <div className="-mt-1.5 mb-2 font-mono text-[11px] text-muted-foreground">{`// ${note}`}</div>}
          <div className="grid grid-cols-[1fr_28px_1fr] gap-1 items-start text-xs">
            <div>
              <div className="font-mono text-neon-orange mb-1 font-semibold">{currentLabel}</div>
              <div className="break-words text-neon-orange/80 leading-relaxed">{show(current)}</div>
            </div>
            <div className="flex items-center justify-center pt-4">
              <ArrowRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            </div>
            <div>
              <div className="font-mono text-neon-green mb-1 font-semibold">{incomingLabel}</div>
              <div className="break-words text-neon-green/80 leading-relaxed">{show(incoming)}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
