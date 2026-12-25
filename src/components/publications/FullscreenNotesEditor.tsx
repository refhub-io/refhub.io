import { useEffect, useState, type RefObject } from 'react';
import { Minimize, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { KbdHint } from '@/components/ui/KbdHint';
import { LazyMarkdownRenderer as MarkdownRenderer } from '@/components/ui/LazyMarkdownRenderer';
import { formatTimeAgo } from '@/lib/utils';

export type NotesTab = 'write' | 'preview';

interface FullscreenNotesEditorProps {
  notes: string;
  onNotesChange: (notes: string) => void;
  tab: NotesTab;
  onTabChange: (tab: NotesTab) => void;
  /** When the paper was last saved, shown as "5s ago"; null before its first save. */
  lastSavedAt: Date | null;
  saving: boolean;
  onSave: () => void;
  /** Leaving asks about unsaved notes first: the dialog decides. */
  onExit: () => void;
  /** Where the save's feedback shows. */
  saveFeedbackRef: RefObject<HTMLDivElement>;
  saveButtonRef: RefObject<HTMLButtonElement>;
  /** The dialog reads the live text from it when Ctrl+S saves. */
  textareaRef: RefObject<HTMLTextAreaElement>;
}

/** The notes field's placeholder, here and in the paper dialog. */
export const NOTES_PLACEHOLDER = `// your_personal_notes...

**Bold text**, *italic*, \`code\`, [links](url)

- bullet points
- supported`;

/** The paper dialog's notes, full screen: write or preview, save without leaving, exit. */
export function FullscreenNotesEditor({
  notes, onNotesChange, tab, onTabChange, lastSavedAt, saving, onSave, onExit, saveFeedbackRef, saveButtonRef, textareaRef,
}: FullscreenNotesEditorProps) {
  // Keeps "saved … ago" current: every second for the first minute, then every 30 seconds.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!lastSavedAt) return;
    const diffSec = Math.floor((Date.now() - lastSavedAt.getTime()) / 1000);
    const id = setInterval(() => setTick((t) => t + 1), diffSec < 60 ? 1000 : 30000);
    return () => clearInterval(id);
  }, [lastSavedAt]);

  const tabClass = (value: NotesTab) => `px-4 py-2 text-sm font-mono rounded-md transition-colors ${
    tab === value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
  }`;

  return (
    <div className="fixed inset-0 bg-background z-50">
      <div className="h-full flex flex-col relative">
        {/* Header with Save, Last-saved indicator, and Close */}
        <div className="border-b border-border bg-card/50 backdrop-blur-xl shrink-0">
          <div className="px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <h2 className="text-base sm:text-lg font-bold font-mono truncate">notes_editor</h2>
              <span className="text-xs text-muted-foreground font-mono hidden sm:inline">(markdown_supported)</span>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
              <span className="text-xs text-muted-foreground font-mono hidden sm:inline" aria-live="polite">
                {lastSavedAt ? formatTimeAgo(lastSavedAt) : 'not saved yet'}
              </span>
              <div ref={saveFeedbackRef} data-quoterm-anchor="publication-save" className="flex min-w-0 flex-col items-end gap-1">
                <Button
                  type="button"
                  variant="glow"
                  size="sm"
                  ref={saveButtonRef}
                  onClick={onSave}
                  disabled={saving}
                  className="h-9 px-3 font-mono shrink-0"
                >
                  <Save className="w-4 h-4 sm:mr-2" />
                  <span className="hidden sm:inline">{saving ? 'saving...' : 'save'}</span>
                  <KbdHint shortcut="Ctrl+S" className="ml-1.5 hidden sm:inline-flex [&_kbd]:bg-white/20 [&_kbd]:border-white/30 [&_kbd]:text-primary-foreground [&_kbd]:shadow-none" size="sm" />
                </Button>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={onExit} className="h-9 px-3 font-mono shrink-0">
                <Minimize className="w-4 h-4 sm:mr-2" />
                <span className="hidden sm:inline">exit_fullscreen</span>
                <KbdHint shortcut="Escape" className="ml-1.5 hidden sm:inline-flex" size="sm" />
              </Button>
            </div>
          </div>
        </div>

        {/* Tabs and Content */}
        <div className="flex-1 overflow-hidden min-h-0 flex flex-col">
          <div className="border-b border-border px-4 sm:px-6 pt-3 sm:pt-4 pb-3 shrink-0">
            <div className="grid w-full grid-cols-2 gap-1 bg-muted p-1 rounded-lg">
              <button type="button" onClick={() => onTabChange('write')} className={tabClass('write')}>write</button>
              <button type="button" onClick={() => onTabChange('preview')} className={tabClass('preview')}>preview</button>
            </div>
          </div>

          {tab === 'write' && (
            <div className="flex-1 px-4 sm:px-6 py-3 sm:py-4 overflow-hidden min-h-0">
              <textarea
                id="fullscreen-notes-textarea"
                ref={textareaRef}
                value={notes}
                onChange={(e) => onNotesChange(e.target.value)}
                autoFocus
                autoCapitalize="sentences"
                autoComplete="off"
                autoCorrect="on"
                spellCheck={true}
                enterKeyHint="enter"
                placeholder={NOTES_PLACEHOLDER}
                className="font-mono text-base w-full h-full resize-none bg-background border border-input rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          )}

          {tab === 'preview' && (
            <div className="flex-1 px-4 sm:px-6 py-3 sm:py-4 overflow-auto min-h-0">
              {notes ? (
                <div className="max-w-4xl mx-auto">
                  <MarkdownRenderer compact>{notes}</MarkdownRenderer>
                </div>
              ) : (
                <p className="text-muted-foreground text-center font-mono mt-12">// no_notes_yet</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
