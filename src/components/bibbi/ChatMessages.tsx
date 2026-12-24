import { useEffect, useMemo, type ReactNode } from 'react';
import type { BibbiMessage, Proposal } from '@/lib/bibbi';
import type { VaultAudience } from '@/lib/bibbiVaults';
import type { BibbiChatStatus } from '@/hooks/useBibbiChat';
import { useSmoothText } from '@/hooks/useSmoothText';
import { useCitedPapers } from '@/hooks/useCitedPapers';
import { BibbiMarkdown } from './BibbiMarkdown';
import { CopyButton } from './CopyButton';
import { answerAsMarkdown } from '@/lib/bibbiAnswerText';
import { ProposalGroup } from './ProposalGroup';
import { ThinkingBlock, WorkingRow } from './ThinkingBlock';
import { PaperCitation } from './PaperCitation';
import { paperIndexFrom, type PaperIndex } from './paperIndex';

function BibbiTurn({ text, reasoning, seedKey, seconds, streaming, waiting = false, papers, copyable = false }: {
  text: string; reasoning?: string | null; seedKey: string; seconds?: number; streaming?: boolean;
  /** Nothing has arrived yet: no text, no thinking (the text shown lags what has arrived). */
  waiting?: boolean;
  papers: PaperIndex;
  /** A stored answer: offer to copy it as markdown. */
  copyable?: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <img alt="" src="/assets/bibbi/curious.webp" width={40} height={40} className="size-9 shrink-0 rounded-full sm:size-10" />
      <div className="min-w-0 flex-1">
        <p className="font-mono text-xs font-semibold text-primary">bibbi</p>
        {reasoning ? <ThinkingBlock reasoning={reasoning} seedKey={seedKey} seconds={seconds} streaming={streaming && !text} /> : null}
        {waiting && <WorkingRow seedKey={seedKey} />}
        {text && <BibbiMarkdown text={text} renderCitation={(id, where) => <PaperCitation itemId={id} where={where} papers={papers} />} bibkeyFor={(id) => papers.get(id)?.bibkey ?? undefined} />}
        {streaming && <span aria-hidden="true" className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-primary align-middle" />}
        {copyable && text && <CopyButton label="copy answer" getText={() => answerAsMarkdown(text, papers)} className="-ml-1.5 mt-0.5" />}
      </div>
    </div>
  );
}

/**
 * The answer being written, revealed at a steady pace however the provider's chunks arrive. Once
 * the answer is complete and fully shown, onSettled hands over to the stored message.
 */
function StreamingTurn({ text, reasoning, papers, complete, onSettled, seedKey }: {
  text: string; reasoning: string; papers: PaperIndex; complete: boolean; onSettled: () => void; seedKey: string;
}) {
  const shown = useSmoothText(text);
  const caughtUp = shown.length >= text.length;
  useEffect(() => { if (complete && caughtUp) onSettled(); }, [complete, caughtUp, onSettled]);
  return <BibbiTurn text={shown} reasoning={reasoning} seedKey={seedKey} streaming={!complete || !caughtUp} waiting={!complete && !text && !reasoning} papers={papers} />;
}

const NO_PROPOSALS: Proposal[] = [];

const MENTION = /\[\[item:([0-9a-zA-Z-]+)(?:\|[^\]]{1,40})?\]\]/g;

/** Your own message, with each paper you mentioned ([[item:<id>]]) as its chip. */
function WithMentions({ text, papers }: { text: string; papers: PaperIndex }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(MENTION)) {
    const at = match.index ?? 0;
    if (at > last) parts.push(text.slice(last, at));
    parts.push(<PaperCitation key={`${at}-${match[1]}`} itemId={match[1]} papers={papers} onPrimary />);
    last = at + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

/**
 * The conversation: your messages, bibbi's answers with thinking and citations, tool activity, and
 * the changes bibbi suggested, under the reply that suggested them.
 */
export function ChatMessages({
  messages, pendingUserText, streamingText, streamingReasoning, streamingMessageId = null, onSettled = () => {}, status, activity, thinkingSeconds,
  proposals = NO_PROPOSALS, vaults, deciding = [], onDecide = () => {}, onApproveAll = () => {},
}: {
  messages: BibbiMessage[];
  pendingUserText: string | null;
  streamingText: string;
  streamingReasoning: string;
  /** The finished answer still being revealed: its stored copy waits until onSettled. */
  streamingMessageId?: string | null;
  onSettled?: () => void;
  status: BibbiChatStatus;
  activity: string[];
  thinkingSeconds: Record<string, number>;
  proposals?: Proposal[];
  vaults?: ReadonlyMap<string, VaultAudience>;
  deciding?: string[];
  onDecide?: (id: string, decision: 'approve' | 'reject') => void;
  onApproveAll?: (ids: string[]) => void;
}) {
  const fromTools = useMemo(() => paperIndexFrom(messages), [messages]);
  const papers = useCitedPapers(messages, fromTools);
  const proposalsByCall = useMemo(() => new Map(proposals.map((p) => [p.tool_call_id, p])), [proposals]);
  const busy = status === 'streaming' || status === 'running_tools';
  return (
    <div className="space-y-5">
      {messages.map((m) => {
        if (m.role === 'user') {
          return <div key={m.id} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground"><WithMentions text={m.content} papers={papers} /></div>;
        }
        if (m.role === 'assistant') {
          const suggested = (m.tool_calls ?? []).flatMap((c) => proposalsByCall.get(c.id) ?? []);
          const hidden = (!m.content && !m.reasoning) || (m.id === streamingMessageId && streamingText);
          if (hidden && !suggested.length) return null;
          return (
            <div key={m.id}>
              {!hidden && <BibbiTurn text={m.content} reasoning={m.reasoning} seedKey={m.id} seconds={thinkingSeconds[m.id]} papers={papers} copyable />}
              {suggested.length > 0 && (
                <div className="pl-12 sm:pl-[52px]">
                  <ProposalGroup proposals={suggested} vaults={vaults} deciding={deciding} onDecide={onDecide} onApproveAll={onApproveAll} />
                </div>
              )}
            </div>
          );
        }
        return null;
      })}
      {pendingUserText && (
        <div className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground"><WithMentions text={pendingUserText} papers={papers} /></div>
      )}
      {status === 'running_tools' && <div className="pl-12"><WorkingRow seedKey={streamingMessageId ?? 'tools'} /></div>}
      {activity.length > 0 && busy && (
        <ul aria-live="polite" className="space-y-0.5 pl-12 font-mono text-xs text-muted-foreground">
          {activity.map((line, i) => <li key={`${i}-${line}`}>// {line}</li>)}
        </ul>
      )}
      {(busy || streamingMessageId) && (streamingText || streamingReasoning || status === 'streaming') && (
        <StreamingTurn text={streamingText} reasoning={streamingReasoning} papers={papers} complete={!busy} onSettled={onSettled} seedKey={streamingMessageId ?? 'streaming'} />
      )}
    </div>
  );
}
