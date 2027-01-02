import { useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { LazyMarkdownRenderer as MarkdownRenderer } from '@/components/ui/LazyMarkdownRenderer';
import { markdownSections } from '@/lib/helpSections';
import { cn } from '@/lib/utils';
import { scrollToSection } from './scrollToSection';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';

/**
 * The help center's faq: topics (h2) as headings, each question (h3) a button that opens its answer in
 * place. A question's id is its slug, so a link can open it (`openId`).
 */
export function FaqTab({ markdown, openId }: { markdown: string; openId?: string }) {
  const sections = useMemo(() => markdownSections(markdown), [markdown]);
  const topics = useMemo(() => sections.filter((s) => s.level === 2).map((topic) => ({
    topic,
    questions: sections.filter((s) => s.level === 3 && s.parentId === topic.id),
  })), [sections]);
  const [open, setOpen] = useState<Set<string>>(() => new Set(openId ? [openId] : []));

  useEffect(() => {
    if (!openId) return;
    setOpen((current) => new Set(current).add(openId));
    scrollToSection(document.getElementById(openId));
  }, [openId]);

  const toggle = (id: string) => setOpen((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  return (
    <div className="space-y-8 px-6 py-5">
      <div className="flex justify-center"><BibbiReaction mood="thinking" size="lg" /></div>
      {topics.map(({ topic, questions }) => (
        <section key={topic.id} aria-labelledby={topic.id}>
          <h3 id={topic.id} className="mb-3 font-mono text-sm font-bold text-primary">
            <span aria-hidden="true">// </span>{topic.title}
          </h3>
          <ul className="divide-y divide-border/60 rounded-xl border border-border/60 bg-card/60">
            {questions.map((q) => {
              const expanded = open.has(q.id);
              return (
                <li key={q.id} id={q.id} className="scroll-mt-4">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={`${q.id}-answer`}
                    onClick={() => toggle(q.id)}
                    className="flex min-h-11 w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted/40"
                  >
                    <ChevronRight aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-90')} />
                    {q.title}
                  </button>
                  {expanded && (
                    <div id={`${q.id}-answer`} className="px-4 pb-4 pl-10">
                      <MarkdownRenderer compact githubLinkIcons className="text-sm">{q.markdown}</MarkdownRenderer>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
