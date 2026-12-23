import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { OPTION_ACTIVE } from '@/lib/optionHighlight';

/**
 * A model id: typed, or picked from the provider's list in a dropdown styled like the app's
 * selects (a native datalist can't be styled).
 */
export function ModelInput({ id, value, onChange, models }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  models: string[];
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const query = value.trim().toLowerCase();
  const matches = (query && !models.includes(value) ? models.filter((m) => m.toLowerCase().includes(query)) : models).slice(0, 60);
  const show = open && matches.length > 0;
  const pick = (model: string) => { onChange(model); setOpen(false); };
  return (
    <div className="relative">
      <Input
        id={id}
        role="combobox"
        aria-expanded={show}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(matches.length - 1, a + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
          if (e.key === 'Enter') { e.preventDefault(); pick(matches[active]); }
          if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
        }}
        placeholder={models.length ? 'pick or type a model id' : 'type a model id'}
        className="font-mono text-base sm:text-sm"
        autoComplete="off"
        spellCheck={false}
      />
      {show && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md">
          {matches.map((model, i) => (
            <li
              key={model}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); pick(model); }}
              onMouseEnter={() => setActive(i)}
              className={cn('cursor-pointer truncate rounded-sm px-2 py-1.5 font-mono text-sm', i === active && OPTION_ACTIVE)}
            >
              {model}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
