import { Link, useLocation } from 'react-router-dom';
import { BookOpen, Bot, Compass, HelpCircle, Keyboard, LifeBuoy, PlayCircle, type LucideIcon } from 'lucide-react';

type Page = 'guides' | 'support';

/**
 * Where else to find help, for the guides and support pages: the help center's tabs (opened right
 * there, with ?help=), the step-by-step guides, the walkthrough video and support. Leaves out the page
 * it's on.
 */
export function MoreHelp({ exclude }: { exclude?: Page }) {
  const { pathname } = useLocation();
  const here = (tab: string) => `${pathname}?help=${tab}`;
  const items: { title: string; line: string; icon: LucideIcon; to: string; page?: Page }[] = [
    { title: 'faq', line: 'answers to common questions, by topic', icon: HelpCircle, to: here('faq') },
    { title: 'guide', line: 'every feature, explained', icon: BookOpen, to: here('guide') },
    { title: 'shortcuts', line: 'every key, in the app (or press ?)', icon: Keyboard, to: here('keyboard') },
    { title: 'ai workflows', line: 'bibbi, chat apps and coding agents', icon: Bot, to: here('ai-workflows') },
    { title: 'step-by-step guides', line: 'one task at a time, with screenshots', icon: Compass, to: '/guides', page: 'guides' },
    { title: 'walkthrough', line: 'a four-minute narrated tour', icon: PlayCircle, to: '/walkthrough' },
    { title: 'support', line: 'write to a person', icon: LifeBuoy, to: '/support', page: 'support' },
  ];
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.filter((item) => item.page !== exclude).map(({ title, line, icon: Icon, to }) => (
        <li key={title}>
          <Link
            to={to}
            aria-label={`${title}, ${line}`}
            className="group flex h-full items-start gap-3 rounded-xl border border-border/60 bg-card/60 px-4 py-3 transition-colors hover:border-primary/50 hover:bg-primary/5"
          >
            <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
            <span className="min-w-0">
              <span className="block font-mono text-sm font-semibold text-foreground">{title}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{line}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
