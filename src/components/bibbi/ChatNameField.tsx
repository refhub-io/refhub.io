import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** The longest name a chat may have (the API's limit). */
export const CHAT_NAME_CHARS = 120;

/**
 * Editing a chat's name in place: enter saves, escape cancels. An empty or unchanged name saves
 * nothing; if saving fails, the field stays open with what was typed.
 */
export function ChatNameField({ initial, onSave, onDone, className }: {
  initial: string;
  onSave: (title: string) => Promise<void>;
  onDone: () => void;
  className?: string;
}) {
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const save = async () => {
    const title = value.replace(/\s+/g, ' ').trim();
    if (!title || title === initial.trim()) { onDone(); return; }
    setSaving(true);
    try {
      await onSave(title);
      onDone();
    } catch {
      setSaving(false);
      ref.current?.focus();
    }
  };
  return (
    <Input
      ref={ref}
      aria-label="chat name"
      value={value}
      maxLength={CHAT_NAME_CHARS}
      disabled={saving}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); void save(); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onDone(); }
      }}
      className={cn('h-8 font-mono text-sm', className)}
    />
  );
}
