import { useEffect, useId, useRef, useState } from 'react';
import { ArrowUp, FileText, Square, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { usePaperMentions } from '@/hooks/usePaperMentions';
import { encodeMentions, insertMention, mentionLabel, mentionQueryAt, mentionsIn, type Mention } from '@/lib/mentions';
import { OPTION_ACTIVE, OPTION_ACTIVE_META } from '@/lib/optionHighlight';

/** Where @ looks for papers: the chat's vault first, then the other vaults bibbi may use. */
export interface MentionScope {
  scopeVaultId: string | null;
  vaults: { id: string; name: string }[];
}

const NO_SCOPE: MentionScope = { scopeVaultId: null, vaults: [] };

/**
 * Where the user writes to bibbi, with the send button inside the box (stop while bibbi is busy).
 * Enter sends, Shift+Enter adds a line, Escape stops bibbi.
 *
 * Typing @ opens a list of the user's papers to mention (with mentionScope): arrow keys and Enter
 * (or Tab, or a click) pick one, Escape closes the list. A picked paper reads @[its title] in the
 * box and shows as a chip above it; it's sent as [[item:<id>]], so bibbi knows which paper is meant
 * (refhub-io/refhub.io#447).
 */
export function ChatComposer({ busy, onSend, onStop, disabled = false, mentionScope }: {
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  disabled?: boolean;
  mentionScope?: MentionScope;
}) {
  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [active, setActive] = useState(0);
  // An @ query closed with Escape stays closed while it's typed on (a literal @handle, say), and
  // opens again once it's something else.
  const [dismissed, setDismissed] = useState<{ start: number; query: string } | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const nextCaret = useRef<number | null>(null);
  const listId = useId();

  const found = mentionScope && mentionScope.vaults.length > 0 ? mentionQueryAt(text, caret) : null;
  const stillDismissed = (q: { start: number; query: string } | null) => Boolean(q && dismissed && q.start === dismissed.start && q.query.startsWith(dismissed.query));
  const query = found && !stillDismissed(found) ? found : null;
  const { results, loading } = usePaperMentions(query ? query.query : null, mentionScope ?? NO_SCOPE);
  const listOpen = Boolean(query);
  const picked = mentionsIn(text, mentions);

  useEffect(() => { setActive(0); }, [query?.start, query?.query, results.length]);
  useEffect(() => {
    if (nextCaret.current === null || !box.current) return;
    box.current.focus();
    box.current.setSelectionRange(nextCaret.current, nextCaret.current);
    nextCaret.current = null;
  });

  const edit = (value: string, at: number) => {
    setText(value);
    setCaret(at);
    if (dismissed && !stillDismissed(mentionQueryAt(value, at))) setDismissed(null);
  };

  const pick = (index: number) => {
    const paper = results[index];
    if (!paper || !query) return;
    const next = insertMention(text, query.start, caret, paper.title);
    setMentions((current) => [...current.filter((m) => m.label !== mentionLabel(paper.title)), { id: paper.id, label: mentionLabel(paper.title) }]);
    nextCaret.current = next.caret;
    edit(next.text, next.caret);
  };

  const unmention = (mention: Mention) => {
    const value = text.replace(`@[${mention.label}] `, '').replace(`@[${mention.label}]`, '');
    setMentions((current) => current.filter((m) => m.label !== mention.label));
    nextCaret.current = Math.min(caret, value.length);
    edit(value, Math.min(caret, value.length));
  };

  const send = () => {
    const value = text.trim();
    if (!value || busy || disabled) return;
    onSend(encodeMentions(value, mentionsIn(value, mentions)));
    setText('');
    setCaret(0);
    setMentions([]);
    setDismissed(null);
  };

  return (
    <div data-composer className="relative">
      {picked.length > 0 && (
        <ul aria-label="mentioned papers" className="mb-2 flex flex-wrap gap-1.5">
          {picked.map((m) => (
            <li key={m.label} className="inline-flex max-w-full items-center gap-1 rounded-full border border-primary/30 bg-primary/10 py-0.5 pl-2 pr-1 font-mono text-xs text-primary">
              <FileText aria-hidden="true" className="size-3 shrink-0" />
              <span className="max-w-[16rem] truncate">{m.label}</span>
              <button type="button" aria-label={`remove mention ${m.label}`} onClick={() => unmention(m)} className="rounded-full p-0.5 hover:bg-primary/20">
                <X aria-hidden="true" className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {listOpen && (
        <div className="absolute bottom-full left-0 right-0 z-20 mb-2 overflow-hidden rounded-xl border bg-popover shadow-lg">
          {results.length > 0 ? (
            <ul id={listId} role="listbox" aria-label="papers to mention" className="max-h-64 overflow-y-auto py-1">
              {results.map((paper, i) => (
                <li
                  key={paper.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => { e.preventDefault(); pick(i); }}
                  onMouseEnter={() => setActive(i)}
                  className={`cursor-pointer px-3 py-2 text-sm ${i === active ? OPTION_ACTIVE : ''}`}
                >
                  <span className="line-clamp-1 font-medium">{paper.title}</span>
                  <span className={`font-mono text-xs ${i === active ? OPTION_ACTIVE_META : 'text-muted-foreground'}`}>{[paper.year, paper.vaultName].filter(Boolean).join(' · ')}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-2 font-mono text-xs text-muted-foreground">{loading ? '// looking…' : '// no papers match'}</p>
          )}
        </div>
      )}
      <Textarea
        ref={box}
        aria-label="message bibbi"
        aria-expanded={mentionScope ? listOpen && results.length > 0 : undefined}
        aria-controls={listOpen && results.length > 0 ? listId : undefined}
        aria-activedescendant={listOpen && results.length > 0 ? `${listId}-${active}` : undefined}
        aria-autocomplete={mentionScope ? 'list' : undefined}
        value={text}
        maxLength={8000}
        rows={1}
        disabled={disabled}
        placeholder={mentionScope && mentionScope.vaults.length > 0 ? 'ask bibbi about your papers… (@ to mention one)' : 'ask bibbi about your papers…'}
        onChange={(e) => edit(e.target.value, e.target.selectionStart ?? e.target.value.length)}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
        onKeyDown={(e) => {
          if (listOpen && results.length > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
            return;
          }
          if (listOpen && results.length > 0 && (e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            pick(active);
            return;
          }
          if (listOpen && e.key === 'Escape') {
            e.preventDefault();
            setDismissed(query);
            return;
          }
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
          if (e.key === 'Escape' && busy) { e.preventDefault(); onStop(); }
        }}
        className="max-h-48 min-h-[3rem] resize-none rounded-2xl py-3 pl-4 pr-14 text-base shadow-sm [field-sizing:content] sm:text-sm"
      />
      {busy ? (
        <Button type="button" size="icon" onClick={onStop} aria-label="stop bibbi" title="stop (esc)" className="absolute bottom-2 right-2 size-8 rounded-full">
          <Square className="size-3 fill-current" />
        </Button>
      ) : (
        <Button type="button" size="icon" onClick={send} disabled={!text.trim() || disabled} aria-label="send" className="absolute bottom-2 right-2 size-8 rounded-full">
          <ArrowUp className="size-4" />
        </Button>
      )}
    </div>
  );
}
