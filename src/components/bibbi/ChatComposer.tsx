import { useState } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

/**
 * Where the user writes to bibbi, with the send button inside the box (stop while bibbi is busy).
 * Enter sends, Shift+Enter adds a line, Escape stops bibbi.
 */
export function ChatComposer({ busy, onSend, onStop, disabled = false }: {
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState('');
  const send = () => {
    const value = text.trim();
    if (!value || busy || disabled) return;
    onSend(value);
    setText('');
  };
  return (
    <div data-composer className="relative">
      <Textarea
        aria-label="message bibbi"
        value={text}
        maxLength={8000}
        rows={1}
        disabled={disabled}
        placeholder="ask bibbi about your papers…"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
          if (e.key === 'Escape' && busy) { e.preventDefault(); onStop(); }
        }}
        className="max-h-48 min-h-[3rem] resize-none rounded-2xl py-3 pl-4 pr-14 text-base shadow-sm [field-sizing:content] sm:text-sm"
      />
      {busy ? (
        <Button type="button" size="icon" variant="outline" onClick={onStop} aria-label="stop bibbi" className="absolute bottom-2 right-2 size-8 rounded-full">
          <Square className="size-3.5" />
        </Button>
      ) : (
        <Button type="button" size="icon" onClick={send} disabled={!text.trim() || disabled} aria-label="send" className="absolute bottom-2 right-2 size-8 rounded-full">
          <ArrowUp className="size-4" />
        </Button>
      )}
    </div>
  );
}
