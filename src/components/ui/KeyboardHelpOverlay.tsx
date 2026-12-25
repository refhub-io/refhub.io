import { useState, useCallback } from 'react';
import { useKeyboardContext } from '@/contexts/KeyboardContext';
import { useHotkeys } from '@/hooks/useKeyboardNavigation';
import { SHORTCUT_HELP, formatCombo } from '@/lib/keyboard';
import { KbdHint } from '@/components/ui/KbdHint';
import { cn } from '@/lib/utils';
import helpGuide from '@/content/help-guide.md?raw';
import aiWorkflowsGuide from '@/content/ai-workflows.md?raw';
import { resources } from '@/config/resources';
import { restartOnboarding } from '@/hooks/useOnboarding';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LazyMarkdownRenderer as MarkdownRenderer } from '@/components/ui/LazyMarkdownRenderer';
import { BookOpen, Copy, Check, Keyboard, FolderGit2, ExternalLink, Bot, RotateCcw } from 'lucide-react';
import { showToast } from '@/lib/toast';

/**
 * Cheatsheet-style keyboard shortcuts overlay.
 * Multi-column grid with grouped card panels, gradient accents, and
 * JetBrains Mono / refhub code aesthetic.
 */
/** One key or combo of a help entry as shown: modifiers in the platform's form (Ctrl+K, ⌘K). */
const displayKey = (part: string) => (part.length <= 3 ? part : formatCombo(part));
/** A help entry's whole combo ("Shift+↓ / Shift+J", "g g / Home") as shown. */
const displayCombo = (combo: string) => combo.split(' / ').map((alt) => alt.split(' ').map(displayKey).join(' ')).join(' / ');

export function KeyboardHelpOverlay() {
  const {
    helpOverlayOpen,
    setHelpOverlayOpen,
    helpOverlayTab,
    setHelpOverlayTab,
    enabled,
    setEnabled,
  } = useKeyboardContext();
  const [copied, setCopied] = useState(false);
  const [guideCopied, setGuideCopied] = useState(false);

  // Register the ? shortcut globally to toggle the help center.
  useHotkeys(
    'global',
    [
      {
        combo: '?',
        description: 'toggle help center',
        handler: () => {
          setHelpOverlayOpen(!helpOverlayOpen);
          return true;
        },
      },
    ],
  );

  const handleCopy = useCallback(async () => {
    const text = SHORTCUT_HELP.map(
      (group) =>
        `## ${group.label}\n` +
        group.shortcuts
          .map((s) => `  ${displayCombo(s.combo).padEnd(20)} ${s.description}`)
          .join('\n'),
    ).join('\n\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showToast({ title: 'shortcuts copied to clipboard' });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast({ title: 'failed to copy', severity: 'error' });
    }
  }, []);

  const handleRestartTour = useCallback(() => {
    setHelpOverlayOpen(false);
    restartOnboarding();
  }, [setHelpOverlayOpen]);

  const handleCopyGuide = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(aiWorkflowsGuide);
      setGuideCopied(true);
      showToast({ title: 'workflows guide copied to clipboard' });
      setTimeout(() => setGuideCopied(false), 2000);
    } catch {
      showToast({ title: 'failed to copy', severity: 'error' });
    }
  }, []);

  return (
    <Dialog open={helpOverlayOpen} onOpenChange={setHelpOverlayOpen}>
      <DialogContent className="dialog-mobile max-w-[100vw] flex flex-col overflow-hidden p-0 gap-0 border-primary/20 shadow-2xl shadow-primary/10 sm:rounded-2xl sm:max-w-3xl sm:h-[85vh] sm:max-h-[85vh]">
        {/* ── Header ────────────────────────────────────────────── */}
        <DialogHeader className="shrink-0 px-6 pt-6 pb-4 border-b border-border/60">
          <div className="flex items-start justify-between gap-4">
            <div>
              <DialogTitle className="font-mono flex items-center gap-2.5 text-xl sm:text-2xl font-bold">
                <span>// <span className="text-gradient">help</span><span className="text-muted-foreground">_center()</span></span>
              </DialogTitle>
              <p className="mt-1 text-xs text-muted-foreground font-mono">keyboard shortcuts + product guide</p>
            </div>
            {helpOverlayTab === 'keyboard' && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCopy}
                className="h-7 font-mono text-[10px] text-muted-foreground hover:text-foreground"
              >
                {copied ? (
                  <Check className="w-3 h-3 mr-1 text-accent" />
                ) : (
                  <Copy className="w-3 h-3 mr-1" />
                )}
                {copied ? 'copied!' : 'copy_all'}
              </Button>
            )}
            {helpOverlayTab === 'guide' && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleRestartTour}
                className="h-7 font-mono text-[10px] text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="w-3 h-3 mr-1" />
                restart_tour
              </Button>
            )}
            {helpOverlayTab === 'ai-workflows' && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCopyGuide}
                className="h-7 font-mono text-[10px] text-muted-foreground hover:text-foreground"
              >
                {guideCopied ? (
                  <Check className="w-3 h-3 mr-1 text-accent" />
                ) : (
                  <Copy className="w-3 h-3 mr-1" />
                )}
                {guideCopied ? 'copied!' : 'copy_guide'}
              </Button>
            )}
          </div>
        </DialogHeader>

        <Tabs value={helpOverlayTab} onValueChange={(value) => setHelpOverlayTab(value as 'keyboard' | 'guide' | 'resources' | 'ai-workflows')} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="shrink-0 border-b border-border/60 px-6 py-3">
            <TabsList className="grid w-full grid-cols-4 font-mono">
              <TabsTrigger value="keyboard" className="gap-2 text-xs">
                <Keyboard className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">keyboard</span>
              </TabsTrigger>
              <TabsTrigger value="guide" className="gap-2 text-xs">
                <BookOpen className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">guide</span>
              </TabsTrigger>
              <TabsTrigger value="resources" className="gap-2 text-xs">
                <FolderGit2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">resources</span>
              </TabsTrigger>
              <TabsTrigger value="ai-workflows" className="gap-2 text-xs">
                <Bot className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">ai_workflows</span>
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="keyboard" className="m-0 min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden">
            {/* ── Shortcut grid ─────────────────────────────────────── */}
            <ScrollArea className="h-full max-h-full">
              <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
                {SHORTCUT_HELP.map((group) => (
                  <div
                    key={group.context}
                    className="rounded-xl border border-border/60 bg-card/60 backdrop-blur-sm overflow-hidden"
                  >
                    {/* Group header */}
                    <div className="px-4 py-2.5 border-b border-border/40 bg-muted/30">
                      <h3 className="text-[11px] font-bold uppercase tracking-[0.15em] text-primary font-mono flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-gradient-primary shadow-sm" />
                        {group.label}
                      </h3>
                    </div>

                    {/* Shortcut rows */}
                    <div className="px-3 py-2 space-y-0.5">
                      {group.shortcuts.map((shortcut, idx) => (
                        <div
                          key={`${shortcut.combo}-${idx}`}
                          className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-muted/40 transition-colors group"
                        >
                          <span className="text-xs text-foreground/70 group-hover:text-foreground/90 transition-colors truncate mr-3">
                            {shortcut.description}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {shortcut.combo.split(' / ').map((combo, i) => (
                              <span key={combo} className="inline-flex items-center gap-0.5">
                                {i > 0 && (
                                  <span className="text-muted-foreground/30 mx-0.5 text-[10px]">
                                    /
                                  </span>
                                )}
                                {combo.split(' ').map((part, j) => (
                                  <kbd
                                    key={`${combo}-${j}`}
                                    className={cn(
                                      'inline-flex items-center justify-center rounded-md border font-mono select-none',
                                      'bg-background/80 border-border/80 text-foreground/80',
                                      'shadow-[0_1px_0_1px_rgba(0,0,0,0.15),inset_0_0.5px_0_rgba(255,255,255,0.05)]',
                                      'min-w-[1.4rem] h-[1.4rem] px-1.5 text-[10px] leading-none',
                                    )}
                                  >
                                    {displayKey(part)}
                                  </kbd>
                                ))}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </TabsContent>

          <TabsContent value="guide" className="m-0 min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden">
            {/* Radix wraps viewport content in a display:table div that grows to the
                widest code line; force it block so prose wraps and pre scrolls. */}
            <ScrollArea className="h-full max-h-full [&_[data-radix-scroll-area-viewport]>div]:!block">
              {/* The overlay sits outside the router, so this is a plain link (a page load). */}
              <a
                href="/guides"
                onClick={() => setHelpOverlayOpen(false)}
                className="mx-6 mt-5 flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/60 px-4 py-3 transition-colors hover:border-primary/40 hover:bg-card/90 group"
              >
                <div className="min-w-0">
                  <p className="font-mono text-sm font-semibold text-foreground">step-by-step guides</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">your first vault, sharing, discovery, bibbi, agents, and moving from zotero, mendeley and others, with screenshots</p>
                </div>
                <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
              </a>
              <MarkdownRenderer compact githubLinkIcons className="px-6 py-5 prose-headings:font-mono prose-h1:mt-0 prose-h2:border-t prose-h2:border-border/60 prose-h2:pt-5">
                {helpGuide}
              </MarkdownRenderer>
            </ScrollArea>
          </TabsContent>

          <TabsContent value="resources" className="m-0 min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden">
            <ScrollArea className="h-full max-h-full">
              <div className="p-6 space-y-3">
                {resources.map((resource) => (
                  <a
                    key={resource.url}
                    href={resource.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/60 backdrop-blur-sm px-4 py-3 hover:border-primary/40 hover:bg-card/90 transition-colors group"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-semibold text-foreground">{resource.name}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{resource.description}</p>
                    </div>
                    <ExternalLink className="w-4 h-4 shrink-0 text-muted-foreground group-hover:text-primary transition-colors" />
                  </a>
                ))}
              </div>
            </ScrollArea>
          </TabsContent>

          <TabsContent value="ai-workflows" className="m-0 min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden">
            <ScrollArea className="h-full max-h-full [&_[data-radix-scroll-area-viewport]>div]:!block">
              <MarkdownRenderer compact githubLinkIcons className="px-6 py-5 prose-headings:font-mono prose-h1:mt-0 prose-h2:border-t prose-h2:border-border/60 prose-h2:pt-5">
                {aiWorkflowsGuide}
              </MarkdownRenderer>
            </ScrollArea>
          </TabsContent>
        </Tabs>

        {/* ── Footer ────────────────────────────────────────────── */}
        <div className="shrink-0 px-6 py-4 border-t border-border/60 bg-muted/20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Label htmlFor="kbd-toggle" className="text-xs text-muted-foreground font-mono cursor-pointer">
                enable_shortcuts
              </Label>
              <Switch
                id="kbd-toggle"
                checked={enabled}
                onCheckedChange={setEnabled}
              />
            </div>
            <p className="text-[10px] text-muted-foreground/40 font-mono hidden sm:block">
              {'// press '}
              <kbd className="inline-flex items-center justify-center rounded border border-border/60 bg-background/60 font-mono px-1 text-[9px] mx-0.5 shadow-sm">?</kbd>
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

/**
 * Small trigger button for the header area.
 * Opens the help center on click.
 */
export function KeyboardShortcutsButton({ className }: { className?: string }) {
  const { openHelpOverlay } = useKeyboardContext();

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => openHelpOverlay('keyboard')}
      title="help center (?)"
      data-onboarding-target="help-center"
      className={cn('h-9 w-9 text-muted-foreground hover:text-primary relative group', className)}
    >
      <Keyboard className="w-4 h-4" />
      <KbdHint shortcut="?" size="xs" className="absolute -bottom-1 -right-1 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
    </Button>
  );
}
