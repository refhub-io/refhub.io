import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import type { BibbiMessage } from '@/lib/bibbi';
import type { BibbiChatStatus } from '@/hooks/useBibbiChat';
import { BibbiMarkdown } from './BibbiMarkdown';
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

/** The conversation: your messages, bibbi's answers with thinking and citations, tool activity. */
export function ChatMessages({ messages, pendingUserText, streamingText, streamingReasoning, status, activity, thinkingSeconds }: {
  messages: BibbiMessage[];
  pendingUserText: string | null;
  streamingText: string;
  streamingReasoning: string;
  status: BibbiChatStatus;
  activity: string[];
  thinkingSeconds: Record<string, number>;
}) {
  const papers = useMemo(() => paperIndexFrom(messages), [messages]);
  const busy = status === 'streaming' || status === 'running_tools';
  return (
    <div className="space-y-5">
      {messages.map((m) => {
        if (m.role === 'user') {
          return <div key={m.id} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground">{m.content}</div>;
        }
        if (m.role === 'assistant') {
          if (!m.content && !m.reasoning) return null;
          return <BibbiTurn key={m.id} text={m.content} reasoning={m.reasoning} seedKey={m.id} seconds={thinkingSeconds[m.id]} papers={papers} />;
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
      {busy && (streamingText || streamingReasoning || status === 'streaming') && (
        <BibbiTurn text={streamingText} reasoning={streamingReasoning} seedKey="streaming" streaming papers={papers} />
      )}
    </div>
  );
}
