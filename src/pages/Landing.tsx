import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, BookOpen, Network, FileDown, Bot } from 'lucide-react';
import { AnimatedGradientBackdrop } from '@/components/layout/AnimatedGradientBackdrop';
import { Wordmark } from '@/components/branding/BrandMark';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useIsDarkMode } from '@/hooks/useIsDarkMode';
import { useIsMobile } from '@/hooks/use-mobile';
import { PromoVideoPlayer } from '@/components/landing/PromoVideoPlayer';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';

// `label` is the snake_case comment heading rendered above each card. It is kept
// separate from `title` on purpose: deriving it from the human-readable title
// only replaced whitespace, so punctuation (e.g. the "&" in "bibtex & apa
// export") leaked into the comment. Decoupling them keeps both readable.
const FEATURES = [
  {
    icon: BookOpen,
    title: 'vaults',
    label: 'vaults',
    body: 'group papers with hierarchical tags. keep a vault private, invite collaborators, or make it public.',
  },
  {
    icon: Network,
    title: 'citation graphs',
    label: 'citation_graphs',
    body: 'link related papers, trace citations, and add markdown notes to explain each connection.',
  },
  {
    icon: FileDown,
    title: 'bibtex, apa & csv export',
    label: 'export',
    body: 'export selections as bibtex, apa, or csv for your next paper or spreadsheet.',
  },
  {
    icon: Bot,
    title: 'agentic workflows',
    label: 'agentic_workflows',
    body: 'use claude skills for the refhub cli and drafting papers to find and cite work in your vaults.',
  },
];

export default function Landing() {
  const { user } = useAuth();
  // / keeps index.html's title; /about, the same page, gets its own (#319).
  useDocumentTitle(useLocation().pathname === '/about' ? 'about' : null);
  const isDark = useIsDarkMode();
  const isMobile = useIsMobile();
  const promoBase = isDark ? '/assets/promo/dark' : '/assets/promo/light';
  // poster is a single attribute on <video>, unlike <source>, so it can't
  // follow a media-query-based pick the way the sources below do - drive
  // both from the same isMobile state instead, so they always match.
  const promoFormat = isMobile ? 'vertical' : 'wide';

  return (
    <div className="brand-page relative min-h-screen overflow-hidden bg-background text-foreground">
      <AnimatedGradientBackdrop lively />
      <div className="relative mx-auto max-w-[1216px] px-5 sm:px-10 lg:px-14">
        <header className="flex items-center justify-between gap-3 py-5 sm:py-7">
          <Link to="/" className="rounded-xl">
            <Wordmark className="text-xl sm:text-2xl" />
          </Link>
          <nav className="flex items-center gap-3 text-sm font-semibold sm:gap-7">
            <a href="#demo" className="hidden text-muted-foreground hover:text-foreground sm:block">watch demo</a>
            <Link to="/codex" className="hidden text-muted-foreground hover:text-foreground sm:block">the codex</Link>
            <ThemeToggle />
            <Button asChild variant="outline" className="rounded-full bg-card/60 px-5">
              <Link to={user ? '/' : '/auth'}>{user ? 'dashboard' : 'sign in'}</Link>
            </Button>
          </nav>
        </header>

        <main>
          <section className="grid items-center gap-10 pb-14 pt-8 md:grid-cols-[1.15fr_1fr] md:gap-8 md:py-16 lg:gap-16 lg:pb-24">
            <div className="min-w-0">
              <p className="max-w-full break-words font-mono text-[11px] font-medium text-primary sm:text-xs">
                // reference_manager_for_<wbr />the_command_line_generation
              </p>
              <h1 className="mb-9 mt-5 text-[clamp(2.5rem,11.3vw,4.75rem)] font-extrabold leading-[1.08] tracking-[-0.05em] md:text-[5.65vw] xl:text-[4.5rem]">
                your research,<br />
                <span className="relative inline-block text-primary">
                  organized.
                  <svg aria-hidden="true" className="absolute -bottom-[0.32em] left-0 w-full text-[hsl(var(--lilac))]" viewBox="0 0 360 23" fill="currentColor">
                    <path d="M4 17Q135 -8 332 8Q356 10 356 16Q355 19 339 17Q163 4 9 22Q-3 23 4 17Z" />
                  </svg>
                </span>
              </h1>
              <p className="max-w-[29rem] pt-2 text-base leading-relaxed text-muted-foreground lg:text-lg lg:leading-8">
                collect papers in vaults, map citations, and share your findings. export clean bibtex, apa, or csv when it’s time to write.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3 max-[375px]:grid">
                <Button asChild variant="glow" size="lg" className="rounded-full px-5 font-mono lg:px-6">
                  <Link to={user ? '/' : '/auth'}>
                    {user ? 'go_to_dashboard' : 'get_started'}
                    <ArrowRight />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="rounded-full bg-transparent px-4 lg:px-6">
                  <Link to="/codex">explore the codex</Link>
                </Button>
              </div>
            </div>

            <div className="relative mx-auto w-[94%] max-w-[29rem] md:w-full">
              <div aria-hidden="true" className="absolute -inset-2 rotate-[5deg] rounded-[36%_46%_26%_32%] border border-primary/40" />
              <ProgressiveImage
                src="/assets/bibbi/reading.webp"
                sizes="(min-width: 768px) 29rem, 94vw"
                priority
                className="relative block w-full rounded-[36%_46%_26%_32%] shadow-xl shadow-[hsl(var(--violet)/0.15)]"
                alt="bibbi the refhub octopus taking notes beside a laptop"
              />
              <svg aria-hidden="true" viewBox="0 0 56 60" fill="currentColor" className="absolute -right-1 top-[3%] w-[13%] text-primary">
                <path d="M21 0Q24 21 42 23Q24 26 21 46Q18 26 0 23Q18 21 21 0M45 35Q46 46 56 47Q46 48 45 60Q43 48 34 47Q43 46 45 35" />
              </svg>
            </div>
          </section>

          <section aria-label="features" className="grid gap-8 border-y border-border py-10 sm:grid-cols-2 lg:grid-cols-4 lg:py-12">
            {FEATURES.map(({ icon: Icon, title, label, body }) => (
              <div key={title}>
                <span className="mb-4 inline-flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Icon className="size-[22px]" />
                </span>
                <h2 className="break-words font-mono text-sm font-semibold">// {label}</h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p>
                {label === 'agentic_workflows' && (
                  <Link to="/meet-bibbi" className="mt-2 inline-flex items-center gap-2 rounded-md py-2 text-sm font-semibold text-primary hover:underline">
                    meet bibbi <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                )}
              </div>
            ))}
          </section>

          <section id="demo" className="mx-auto max-w-4xl space-y-5 py-14 sm:py-20">
            <h2 className="font-mono text-sm text-primary">// see_it_in_action</h2>
            <div className="overflow-hidden rounded-3xl border border-border shadow-xl shadow-primary/10">
              <PromoVideoPlayer
                key={`${promoBase}-${promoFormat}`}
                poster={`${promoBase}/${promoFormat}-poster.jpg`}
                src={`${promoBase}/${promoFormat}.mp4`}
                className="aspect-[9/16] w-full md:aspect-video"
              />
            </div>
          </section>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 py-6 text-sm text-muted-foreground">
          <p>&copy; 2026 refhub.io</p>
          <div className="flex items-center gap-4">
            <Link to="/privacy" className="transition-colors hover:text-foreground">privacy</Link>
            <Link to="/tos" className="transition-colors hover:text-foreground">terms</Link>
            <Link to="/codex" className="transition-colors hover:text-foreground">the codex</Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
