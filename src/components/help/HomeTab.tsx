import type { ReactNode } from 'react';
import { BookOpen, Bot, Compass, HelpCircle, Keyboard, LifeBuoy, type LucideIcon } from 'lucide-react';
import { HELP_POPULAR } from '@/config/helpPopular';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';
import { cn } from '@/lib/utils';
import type { HelpTab } from '@/lib/helpSearch';

const CHANGELOG_URL = 'https://github.com/refhub-io/refhub.io/blob/main/CHANGELOG.md';

const CARDS: { title: string; line: string; icon: LucideIcon; tab?: HelpTab; href?: string }[] = [
  { title: 'guides', line: 'step by step, with screenshots', icon: Compass, tab: 'guides' },
  { title: 'faq', line: 'answers, by topic', icon: HelpCircle, tab: 'faq' },
  { title: 'guide', line: 'every feature explained', icon: BookOpen, tab: 'guide' },
  { title: 'shortcuts', line: 'move around by keyboard', icon: Keyboard, tab: 'keyboard' },
  { title: 'ai agents', line: 'cli, skill, mcp and chat apps', icon: Bot, tab: 'ai-workflows' },
  { title: 'support', line: 'write to us', icon: LifeBuoy, href: '/support' },
];

/**
 * The help center's front door: bibbi (waving) asking what you're looking for, the search box, the
 * places to go, popular answers, and this page's version.
 */
export function HomeTab({ onOpen, onNavigate, onWhatsNew, search, searching = false }: {
  onOpen: (tab: HelpTab, sectionId?: string) => void;
  onNavigate: (href: string) => void;
  onWhatsNew: () => void;
  search?: ReactNode;
  /** While a search shows its results (under the box), the rest steps aside. */
  searching?: boolean;
}) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-6 sm:py-8">
      <div className="flex flex-col items-center text-center">
        {/* bibbi greets above the heading, never in front of its //. While a search shows its results
            (which bring their own bibbi) it folds away, height and opacity gliding, and unfolds after. */}
        <div
          data-greeting
          aria-hidden={searching || undefined}
          className={cn(
            'grid w-full justify-items-center motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-300 motion-safe:ease-out',
            searching ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100',
          )}
        >
          <div className="min-h-0 overflow-hidden"><div className="pb-4"><BibbiReaction mood="waving" size="lg" priority /></div></div>
        </div>
        <div className="min-w-0">
          <h3 className="font-mono text-lg font-bold text-foreground sm:text-xl">
            // <span className="text-gradient">how_can_we_help</span>()
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">search the guide, faq, shortcuts and ai workflows, or pick a place to start.</p>
        </div>
      </div>

      {search}

      {!searching && <div className="flex flex-col gap-6 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {CARDS.map(({ title, line, icon: Icon, tab, href }) => (
          <button
            key={title}
            type="button"
            aria-label={`${title}, ${line}`}
            onClick={() => (href ? onNavigate(href) : onOpen(tab!, undefined))}
            className="group flex min-h-[5.5rem] flex-col items-start gap-1.5 rounded-xl border border-border/60 bg-card/60 p-3.5 text-left transition-colors hover:border-primary/50 hover:bg-primary/5"
          >
            <Icon aria-hidden="true" className="size-4 text-muted-foreground transition-colors group-hover:text-primary" />
            <span className="font-mono text-sm font-semibold text-foreground">{title}</span>
            <span className="text-xs leading-snug text-muted-foreground">{line}</span>
          </button>
        ))}
      </div>

      <div>
        <h4 className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-primary">popular</h4>
        <ul className="mt-2 flex flex-wrap gap-2">
          {HELP_POPULAR.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                onClick={() => (item.href ? onNavigate(item.href) : onOpen(item.tab, item.sectionId))}
                className="min-h-9 rounded-full border border-border/60 px-3 py-1.5 font-mono text-xs text-foreground/80 transition-colors hover:border-primary/50 hover:text-primary"
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border/60 pt-4 font-mono text-xs text-muted-foreground">
        <span>v{__APP_VERSION__}</span>
        <span aria-hidden="true">·</span>
        <button type="button" onClick={onWhatsNew} className="underline-offset-2 hover:text-primary hover:underline">what's new</button>
        <span aria-hidden="true">·</span>
        <a href={CHANGELOG_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-primary hover:underline">changelog</a>
      </p>
      </div>}
    </div>
  );
}
