import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import type { BibbiMessage, Proposal } from '@/lib/bibbi';
import type { VaultAudience } from '@/lib/bibbiVaults';
import type { BibbiChatStatus } from '@/hooks/useBibbiChat';
import { useSmoothText } from '@/hooks/useSmoothText';
import { BibbiMarkdown } from './BibbiMarkdown';
import { ProposalGroup } from './ProposalGroup';
import { ThinkingBlock } from './ThinkingBlock';
import { paperIndexFrom, type PaperIndex } from './paperIndex';

function Citation({ itemId, where, papers }: { itemId: string; where?: string; papers: PaperIndex }) {
  const paper = papers.get(itemId);
  if (!paper) return <span className="font-mono text-xs text-muted-foreground" title="bibbi cited a paper that isn't in what it read">[paper not in your vaults]</span>;
  const label = `${paper.title}${where ? ` (${where})` : ''}`;
  const chip = 'mx-0.5 inline-flex max-w-full items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 align-baseline text-xs font-medium text-primary no-underline hover:bg-primary/20';
  return paper.vaultId
    ? <Link to={`/vault/${paper.vaultId}`} className={chip}><FileText aria-hidden="true" className="size-3 shrink-0" /><span className="truncate">{label}</span></Link>
    : <span className={chip}><FileText aria-hidden="true" className="size-3 shrink-0" /><span className="truncate">{label}</span></span>;
}

function BibbiTurn({ text, reasoning, seedKey, seconds, streaming, papers }: {
  text: string; reasoning?: string | null; seedKey: string; seconds?: number; streaming?: boolean; papers: PaperIndex;
}) {
  return (
    <div className="flex items-start gap-3">
      <img alt="" src="/assets/bibbi/curious.webp" width={40} height={40} className="size-9 shrink-0 rounded-full sm:size-10" />
      <div className="min-w-0 flex-1">
        <p className="font-mono text-xs font-semibold text-primary">bibbi</p>
        {reasoning ? <ThinkingBlock reasoning={reasoning} seedKey={seedKey} seconds={seconds} streaming={streaming && !text} /> : null}
        {text && <BibbiMarkdown text={text} renderCitation={(id, where) => <Citation itemId={id} where={where} papers={papers} />} />}
        {streaming && <span aria-hidden="true" className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-primary align-middle" />}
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
  return <BibbiTurn text={shown} reasoning={reasoning} seedKey={seedKey} streaming={!complete || !caughtUp} papers={papers} />;
}

const NO_PROPOSALS: Proposal[] = [];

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
  const papers = useMemo(() => paperIndexFrom(messages), [messages]);
  const proposalsByCall = useMemo(() => new Map(proposals.map((p) => [p.tool_call_id, p])), [proposals]);
  const busy = status === 'streaming' || status === 'running_tools';
  return (
    <div className="space-y-5">
      {messages.map((m) => {
        if (m.role === 'user') {
          return <div key={m.id} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground">{m.content}</div>;
        }
        if (m.role === 'assistant') {
          const suggested = (m.tool_calls ?? []).flatMap((c) => proposalsByCall.get(c.id) ?? []);
          const hidden = (!m.content && !m.reasoning) || (m.id === streamingMessageId && streamingText);
          if (hidden && !suggested.length) return null;
          return (
            <div key={m.id}>
              {!hidden && <BibbiTurn text={m.content} reasoning={m.reasoning} seedKey={m.id} seconds={thinkingSeconds[m.id]} papers={papers} />}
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
        <div className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground">{pendingUserText}</div>
      )}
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
