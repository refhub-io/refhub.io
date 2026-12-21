import { useState } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

/** Where the user writes to bibbi: Enter sends, Shift+Enter adds a line, Escape stops bibbi. */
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
    <div className="flex items-end gap-2 border-t border-border bg-background p-3 sm:p-4 sm:pr-20">
      <Textarea
        aria-label="message bibbi"
        value={text}
        maxLength={8000}
        rows={2}
        disabled={disabled}
        placeholder="ask bibbi about your papers…"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
          if (e.key === 'Escape' && busy) { e.preventDefault(); onStop(); }
        }}
        className="min-h-[2.75rem] resize-none text-base sm:text-sm"
      />
      {busy ? (
        <Button type="button" variant="outline" onClick={onStop} className="font-mono" aria-label="stop bibbi">
          <Square className="size-4" /><span className="ml-2 hidden sm:inline">stop</span>
        </Button>
      ) : (
        <Button type="button" onClick={send} disabled={!text.trim() || disabled} className="font-mono" aria-label="send">
          <ArrowUp className="size-4" /><span className="ml-2 hidden sm:inline">send</span>
        </Button>
      )}
    </div>
  );
}
