import { useEffect } from 'react';
import { ArrowRight, ArrowUpRight, FilePenLine, KeyRound, Search, Terminal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Wordmark } from '@/components/branding/BrandMark';
import { PromoVideoPlayer } from '@/components/landing/PromoVideoPlayer';
import { AnimatedGradientBackdrop } from '@/components/layout/AnimatedGradientBackdrop';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/useAuth';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useIsDarkMode } from '@/hooks/useIsDarkMode';
import { useIsMobile } from '@/hooks/use-mobile';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';

const EXAMPLES = [
  {
    label: 'find papers',
    icon: Search,
    tool: 'refhub-skill',
    question: 'which papers in my vault compare maps and charts?',
    answer: 'i found three. two compare how fast people spot patterns, and one looks at accuracy. want to see the methods side by side?',
  },
  {
    label: 'draft',
    icon: FilePenLine,
    tool: 'refhub-paper-drafter',
    question: 'help me open the related work section.',
    answer: 'how about this opening? “studies comparing maps and charts ask two different questions. how quickly can readers spot a pattern, and how often do they get it right?”',
  },
  {
    label: 'cli',
    icon: Terminal,
    tool: 'refhub-cli',
    question: 'how do i search my vault for those papers from the terminal?',
    answer: 'replace your-vault-id with the id of your vault to find papers about maps.',
    command: 'refhub items search --vault "your-vault-id" --q "maps"',
  },
];

export default function Bibbi() {
  useDocumentTitle('meet bibbi');
  const { user } = useAuth();
  useEffect(() => { window.scrollTo(0, 0); }, []);
  // the same 24 s clip in each theme: wide on larger screens, 4:5 on phones
  const videoBase = `/assets/promo/bibbi/${useIsDarkMode() ? 'dark' : 'light'}`;
  const videoFormat = useIsMobile() ? 'portrait' : 'wide';

  return (
    <div className="brand-page relative min-h-screen overflow-hidden bg-background">
      <AnimatedGradientBackdrop />
      <div className="relative mx-auto max-w-5xl px-5 sm:px-10">
        <header className="flex items-center justify-between py-5 sm:py-7">
          <Link to="/" className="rounded-xl">
            <Wordmark className="text-xl sm:text-2xl" />
          </Link>
          <nav className="flex items-center gap-4 sm:gap-7">
            <Link to="/about" className="rounded-md text-sm font-semibold text-muted-foreground hover:text-foreground">about</Link>
            <ThemeToggle />
          </nav>
        </header>

        <main className="pb-14">
          <section className="grid items-center gap-8 pb-12 pt-5 text-center md:grid-cols-[1.25fr_1fr] md:gap-x-12 md:gap-y-7 md:pb-16 md:pt-8 md:text-left">
            <div className="md:self-end">
              <p className="font-mono text-xs font-medium text-primary sm:text-sm">// research_agent • preview</p>
              <h1 className="mt-4 text-[clamp(2.75rem,12vw,4.75rem)] font-extrabold leading-tight tracking-[-0.045em] [word-spacing:0.06em] md:text-[clamp(3rem,7vw,4.75rem)]">
                hi, i’m <span className="relative inline-block text-primary">
                  bibbi!
                  <svg aria-hidden="true" viewBox="0 0 220 20" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" className="absolute -bottom-1 left-0 w-full -rotate-2 text-[hsl(var(--lilac))]">
                    <path d="M5 14Q80 -2 212 9M65 16Q134 10 181 15" />
                  </svg>
                </span>
              </h1>
            </div>
            <div className="md:self-start">
              <p className="text-xl font-bold tracking-tight sm:text-2xl">eight arms, one reading list.</p>
              <p className="mx-auto mt-3 max-w-md leading-relaxed text-muted-foreground md:mx-0 lg:text-lg">
                i’m refhub’s little octopus. chat with me about your vaults: i find papers, read what you’ve saved and answer with citations to your own library. drafting comes next.
              </p>
              <Link
                to={user ? '/bibbi/chat' : '/auth'}
                className="mx-auto mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 font-mono text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary/90 md:mx-0"
              >
                {user ? 'open bibbi' : 'sign in to chat with bibbi'} <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
              <div className="mx-auto mt-6 flex max-w-md items-start gap-3 text-left text-sm leading-6 md:mx-0">
                <KeyRound aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary" />
                <p>bring your own language model API key. <span className="block text-muted-foreground">openai, mistral, deepseek, gemini, or any openai-compatible endpoint over https; you pay your provider directly.</span></p>
              </div>
            </div>

            <div className="relative row-start-2 mx-auto w-[68%] max-w-60 md:col-start-2 md:row-span-2 md:row-start-1 md:w-full md:max-w-[22rem]">
              <div aria-hidden="true" className="absolute -inset-2 rotate-6 rounded-[45%_30%_42%_33%] border border-primary/50" />
              <ProgressiveImage
                src="/assets/bibbi/idea.webp"
                alt="bibbi the purple octopus holding up a glowing light bulb"
                sizes="(min-width: 768px) 22rem, 68vw"
                priority
                className="relative block w-full rounded-[45%_30%_42%_33%] shadow-2xl shadow-primary/20"
              />
              <svg aria-hidden="true" viewBox="0 0 64 68" fill="currentColor" className="absolute -left-[6%] top-[12%] w-[16%] text-primary">
                <path d="M25 0Q28 23 48 26Q28 29 25 52Q22 29 2 26Q22 23 25 0M51 40Q53 52 63 54Q53 56 51 68Q49 56 39 54Q49 52 51 40" />
              </svg>
            </div>
          </section>

          <section className="pb-12 md:pb-16">
            <h2 className="mb-4 font-mono text-sm font-semibold text-primary">// see_bibbi_in_action</h2>
            <div data-testid="bibbi-video" className="mx-auto max-w-md overflow-hidden rounded-3xl border border-border shadow-xl shadow-primary/10 md:max-w-none">
              <PromoVideoPlayer
                key={`${videoBase}-${videoFormat}`}
                poster={`${videoBase}/${videoFormat}-poster.jpg`}
                src={`${videoBase}/${videoFormat}.mp4`}
                className="aspect-[4/5] w-full md:aspect-video"
              />
            </div>
          </section>

          <Tabs defaultValue={EXAMPLES[0].tool}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
              <h2 className="font-mono text-sm font-semibold text-primary">// sample_conversations</h2>
              <TabsList aria-label="sample conversations" className="h-auto w-full rounded-2xl border bg-card sm:w-auto">
                {EXAMPLES.map(({ label, icon: Icon, tool }) => (
                  <TabsTrigger key={tool} value={tool} className="min-h-10 flex-1 gap-2 rounded-xl px-2 text-xs sm:px-4 sm:text-sm">
                    <Icon aria-hidden="true" className="size-4" /> {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            {EXAMPLES.map(({ tool, question, answer, command }) => (
              <TabsContent key={tool} value={tool} className="rounded-3xl">
                <Card className="rounded-3xl border-2 p-4 sm:p-7">
                  <div className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-sm bg-primary px-4 py-3 text-sm font-medium leading-relaxed text-primary-foreground sm:text-base">
                    {question}
                  </div>
                  <div className="mt-5 flex items-start gap-3 sm:gap-4">
                    <ProgressiveImage alt="" src="/assets/bibbi/curious.webp" sizes="48px" className="size-10 rounded-full sm:size-12" />
                    <div className="min-w-0">
                      <h3 className="font-mono text-sm font-semibold text-primary">bibbi</h3>
                      <p className="mt-1 max-w-xl text-sm leading-relaxed sm:text-base">{answer}</p>
                      {command && <code className="mt-3 block rounded-xl border bg-background p-3 text-sm [overflow-wrap:anywhere]">{command}</code>}
                      <a href={`https://github.com/refhub-io/${tool}`} className="mt-3 inline-flex items-center gap-1.5 rounded-md py-1 font-mono text-xs text-primary hover:underline sm:text-sm">
                        {tool} <ArrowUpRight aria-hidden="true" className="size-4" />
                      </a>
                    </div>
                  </div>
                </Card>
              </TabsContent>
            ))}
          </Tabs>
        </main>
      </div>
    </div>
  );
}
