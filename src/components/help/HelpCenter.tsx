// The help center's content: tabs (home, shortcuts, guide, faq, guides, ai workflows, resources), one
// search across all of them, a contents list for long tabs, and links from guide sections to their
// step-by-step guide. Loaded on first open (KeyboardHelpOverlay is the light shell in the startup code).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Bot, Check, Compass, Copy, FolderGit2, HelpCircle, Home, Keyboard, RotateCcw, type LucideIcon } from 'lucide-react';
import helpGuide from '@/content/help-guide.md?raw';
import faqMarkdown from '@/content/faq.md?raw';
import aiWorkflowsGuide from '@/content/ai-workflows.md?raw';
import { useKeyboardContext } from '@/contexts/KeyboardContext';
import { useWhatsNew } from '@/contexts/WhatsNewContext';
import { restartOnboarding } from '@/hooks/useOnboarding';
import { buildHelpIndex, type HelpHit } from '@/lib/helpSearch';
import { markdownSections } from '@/lib/helpSections';
import type { HelpTab } from '@/lib/helpTabs';
import { GUIDE_LINKS } from '@/config/helpPopular';
import { SHORTCUT_HELP, formatCombo } from '@/lib/keyboard';
import { showToast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { HomeTab } from './HomeTab';
import { FaqTab } from './FaqTab';
import { GuidesTab } from './GuidesTab';
import { KeyboardTab } from './KeyboardTab';
import { ResourcesTab } from './ResourcesTab';
import { HelpSearch } from './HelpSearch';
import { HelpContents } from './HelpContents';
import { currentSection } from './currentSection';
import { scrollToSection as flash } from './scrollToSection';

const TABS: { tab: HelpTab; label: string; icon: LucideIcon }[] = [
  { tab: 'home', label: 'home', icon: Home },
  { tab: 'keyboard', label: 'shortcuts', icon: Keyboard },
  { tab: 'guide', label: 'guide', icon: BookOpen },
  { tab: 'faq', label: 'faq', icon: HelpCircle },
  { tab: 'guides', label: 'guides', icon: Compass },
  { tab: 'ai-workflows', label: 'ai_workflows', icon: Bot },
  { tab: 'resources', label: 'resources', icon: FolderGit2 },
];

const displayKey = (part: string) => (part.length <= 3 ? part : formatCombo(part));
const displayCombo = (combo: string) => combo.split(' / ').map((alt) => alt.split(' ').map(displayKey).join(' ')).join(' / ');
// The header's per-tab actions: icon-only on phones, so the title keeps one line on every tab.
const HEADER_ACTION = 'h-7 shrink-0 px-2 font-mono text-[10px] text-muted-foreground hover:text-foreground';
const PROSE = 'min-w-0 max-w-none px-6 py-5 prose-pre:overflow-x-auto prose-headings:font-mono prose-headings:scroll-mt-24 prose-h1:mt-0 prose-h2:border-t prose-h2:border-border/60 prose-h2:pt-5';

/** A long markdown tab: contents (column on desktop, "jump to" on phones), the text, guide links. */
function MarkdownTab({ markdown, sectionId, searchBox, onNavigate }: { markdown: string; sectionId?: string; searchBox: ReactNode; onNavigate: (href: string) => void }) {
  const sections = useMemo(() => markdownSections(markdown), [markdown]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string | undefined>(sections[0]?.id);
  const [linkSlots, setLinkSlots] = useState<{ el: HTMLElement; slug: string }[]>([]);

  // "step-by-step guide →" under the headings that have one, and the section being read
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const slots = Object.entries(GUIDE_LINKS).flatMap(([id, slug]) => {
      const heading = body.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
      if (!heading) return [];
      const el = document.createElement('div');
      heading.insertAdjacentElement('afterend', el);
      return [{ el, slug }];
    });
    setLinkSlots(slots);
    const headings = [...body.querySelectorAll<HTMLElement>('h2[id], h3[id]')];
    const scroller = body.closest<HTMLElement>('[data-help-scroll]');
    let frame = 0;
    const update = () => {
      frame = 0;
      if (!scroller) return;
      const origin = scroller.getBoundingClientRect().top - scroller.scrollTop;
      const tops = headings.map((h) => ({ id: h.id, top: h.getBoundingClientRect().top - origin }));
      const id = currentSection(tops, scroller);
      if (id) setActiveId(id);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    scroller?.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller?.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
      slots.forEach((s) => s.el.remove());
    };
  }, [markdown]);

  useEffect(() => {
    if (!sectionId) return;
    setActiveId(sectionId);
    flash(document.getElementById(sectionId));
  }, [sectionId]);
  const jump = (id: string) => { setActiveId(id); flash(document.getElementById(id)); };

  return (
    // min-w-0 all the way down, so a wide code block scrolls inside itself instead of widening the tab
    <div className="flex min-h-0 min-w-0 flex-1">
      <aside className="hidden w-56 shrink-0 overflow-y-auto overflow-x-hidden border-r border-border/60 px-3 py-5 lg:block">
        <HelpContents sections={sections} activeId={activeId} onJump={jump} variant="column" />
      </aside>
      <div data-help-scroll className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
        <div className="sticky top-0 z-10 space-y-2 border-b border-border/60 bg-background/95 px-6 py-3 backdrop-blur">
          {searchBox}
          <div className="lg:hidden"><HelpContents sections={sections} activeId={activeId} onJump={jump} variant="menu" /></div>
        </div>
        <div ref={bodyRef}>
          <MarkdownRenderer compact githubLinkIcons className={PROSE}>{markdown}</MarkdownRenderer>
        </div>
        {linkSlots.map(({ el, slug }) => createPortal(
          <a
            href={`/guides/${slug}`}
            onClick={(e) => { e.preventDefault(); onNavigate(`/guides/${slug}`); }}
            className="not-prose mb-3 inline-flex items-center gap-1.5 rounded-full border border-border/60 px-3 py-1 font-mono text-xs text-primary transition-colors hover:border-primary/50 hover:bg-primary/5"
          >
            step-by-step guide <ArrowRight aria-hidden="true" className="size-3" />
          </a>,
          el,
          slug + el.previousElementSibling?.id,
        ))}
      </div>
    </div>
  );
}

export default function HelpCenter() {
  const { helpOverlayOpen, setHelpOverlayOpen, helpOverlayTab, setHelpOverlayTab, helpOverlaySection, openHelpOverlay, enabled, setEnabled } = useKeyboardContext();
  const { openDialog: openWhatsNew } = useWhatsNew();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState<'shortcuts' | 'workflows' | null>(null);
  const index = useMemo(() => buildHelpIndex({ guide: helpGuide, faq: faqMarkdown, aiWorkflows: aiWorkflowsGuide }), []);
  const searching = query.trim().length >= 2;

  useEffect(() => { if (!helpOverlayOpen) setQuery(''); }, [helpOverlayOpen]);

  const goTo = useCallback((href: string) => { setHelpOverlayOpen(false); navigate(href); }, [navigate, setHelpOverlayOpen]);
  const choose = useCallback((hit: HelpHit) => {
    setQuery('');
    if (hit.href) goTo(hit.href);
    else openHelpOverlay(hit.tab, hit.sectionId);
  }, [goTo, openHelpOverlay]);

  const copy = async (what: 'shortcuts' | 'workflows') => {
    const text = what === 'workflows'
      ? aiWorkflowsGuide
      : SHORTCUT_HELP.map((g) => `## ${g.label}\n${g.shortcuts.map((s) => `  ${displayCombo(s.combo).padEnd(20)} ${s.description}`).join('\n')}`).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      showToast({ title: what === 'workflows' ? 'Workflows guide copied to clipboard' : 'Shortcuts copied to clipboard' });
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      showToast({ title: 'Failed to copy', severity: 'error' });
    }
  };

  const searchBox = (autoFocus = false) => (
    <HelpSearch index={index} query={query} onQueryChange={setQuery} onChoose={choose} onOpenFaq={() => { setQuery(''); setHelpOverlayTab('faq'); }} autoFocus={autoFocus} />
  );
  // A tab without its own layout: the search on top (sticky), then the content or the results.
  const plain = (content: ReactNode) => (
    <div data-help-scroll className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
      <div className="sticky top-0 z-10 border-b border-border/60 bg-background/95 px-6 py-3 backdrop-blur">{searchBox()}</div>
      {!searching && content}
    </div>
  );

  return (
    <Dialog open={helpOverlayOpen} onOpenChange={setHelpOverlayOpen}>
      <DialogContent
        onEscapeKeyDown={(e) => { if (query) { e.preventDefault(); setQuery(''); } }}
        className="dialog-mobile flex max-w-[100vw] flex-col gap-0 overflow-hidden border-primary/20 p-0 shadow-2xl shadow-primary/10 sm:h-[88vh] sm:max-h-[88vh] sm:max-w-5xl sm:rounded-2xl"
      >
        <DialogHeader className="shrink-0 border-b border-border/60 px-6 pb-3 pt-5">
          {/* The per-tab action sits beside the close button, outside the text's flow, and the title
              always keeps room for it: the header is the same height on every tab. */}
          <div className="relative pr-16 sm:pr-36">
            <div className="min-w-0">
              <DialogTitle className="flex items-center gap-2.5 font-mono text-xl font-bold sm:text-2xl">
                <span>// <span className="text-gradient">help</span><span className="text-muted-foreground">_center()</span></span>
              </DialogTitle>
              <DialogDescription className="mt-1 font-mono text-xs text-muted-foreground">guides, answers, shortcuts and ai workflows</DialogDescription>
            </div>
            <div className="absolute right-6 top-0 flex items-center">
            {helpOverlayTab === 'keyboard' && (
              <Button variant="ghost" size="sm" onClick={() => void copy('shortcuts')} aria-label="copy_all" title="copy all shortcuts" className={HEADER_ACTION}>
                {copied === 'shortcuts' ? <Check className="h-3 w-3 text-accent sm:mr-1" /> : <Copy className="h-3 w-3 sm:mr-1" />}
                <span className="hidden sm:inline">{copied === 'shortcuts' ? 'copied!' : 'copy_all'}</span>
              </Button>
            )}
            {helpOverlayTab === 'guide' && (
              <Button variant="ghost" size="sm" onClick={() => { setHelpOverlayOpen(false); restartOnboarding(); }} aria-label="restart_tour" title="restart the tour" className={HEADER_ACTION}>
                <RotateCcw className="h-3 w-3 sm:mr-1" /><span className="hidden sm:inline">restart_tour</span>
              </Button>
            )}
            {helpOverlayTab === 'ai-workflows' && (
              <Button variant="ghost" size="sm" onClick={() => void copy('workflows')} aria-label="copy_guide" title="copy the workflows guide" className={HEADER_ACTION}>
                {copied === 'workflows' ? <Check className="h-3 w-3 text-accent sm:mr-1" /> : <Copy className="h-3 w-3 sm:mr-1" />}
                <span className="hidden sm:inline">{copied === 'workflows' ? 'copied!' : 'copy_guide'}</span>
              </Button>
            )}
            </div>
          </div>
        </DialogHeader>

        <Tabs value={helpOverlayTab} onValueChange={(value) => { setQuery(''); setHelpOverlayTab(value as HelpTab); }} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="shrink-0 border-b border-border/60 px-4 py-2.5 sm:px-6">
            <TabsList className="flex h-auto w-full justify-between gap-1 font-mono">
              {TABS.map(({ tab, label, icon: Icon }) => (
                <TabsTrigger key={tab} value={tab} aria-label={label} className="min-h-10 flex-1 gap-1.5 px-2 text-xs sm:min-h-0">
                  <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span className={cn('truncate', helpOverlayTab === tab ? 'inline' : 'hidden md:inline')}>{label}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value="home" className="m-0 min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden">
            <HomeTab onOpen={(tab, id) => openHelpOverlay(tab, id)} onNavigate={goTo} onWhatsNew={() => { setHelpOverlayOpen(false); openWhatsNew(); }} search={searchBox(true)} searching={searching} />
          </TabsContent>
          <TabsContent value="keyboard" className="m-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">{plain(<KeyboardTab />)}</TabsContent>
          <TabsContent value="guide" className="m-0 flex min-h-0 min-w-0 flex-1 data-[state=inactive]:hidden">
            {helpOverlayTab === 'guide' && <MarkdownTab markdown={helpGuide} sectionId={helpOverlaySection} searchBox={searchBox()} onNavigate={goTo} />}
          </TabsContent>
          <TabsContent value="faq" className="m-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">{plain(<FaqTab markdown={faqMarkdown} openId={helpOverlayTab === 'faq' ? helpOverlaySection : undefined} />)}</TabsContent>
          <TabsContent value="guides" className="m-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">{plain(<GuidesTab onNavigate={goTo} />)}</TabsContent>
          <TabsContent value="ai-workflows" className="m-0 flex min-h-0 min-w-0 flex-1 data-[state=inactive]:hidden">
            {helpOverlayTab === 'ai-workflows' && <MarkdownTab markdown={aiWorkflowsGuide} sectionId={helpOverlaySection} searchBox={searchBox()} onNavigate={goTo} />}
          </TabsContent>
          <TabsContent value="resources" className="m-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">{plain(<ResourcesTab />)}</TabsContent>
        </Tabs>

        <div className="shrink-0 border-t border-border/60 bg-muted/20 px-6 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Label htmlFor="kbd-toggle" className="cursor-pointer font-mono text-xs text-muted-foreground">enable_shortcuts</Label>
              <Switch id="kbd-toggle" checked={enabled} onCheckedChange={setEnabled} />
            </div>
            <p className="hidden font-mono text-[10px] text-muted-foreground/40 sm:block">
              {'// press '}
              <kbd className="mx-0.5 inline-flex items-center justify-center rounded border border-border/60 bg-background/60 px-1 font-mono text-[9px] shadow-sm">?</kbd>
              {' to toggle \u2022 edit '}
              <span className="text-primary/60">kbd.config.ts</span>
              {' to remap'}
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
