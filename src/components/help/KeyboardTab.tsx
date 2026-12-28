import { SHORTCUT_HELP, formatCombo } from '@/lib/keyboard';
import { cn } from '@/lib/utils';

/** One key or combo of a help entry as shown: modifiers in the platform's form (Ctrl+K, ⌘K). */
const displayKey = (part: string) => (part.length <= 3 ? part : formatCombo(part));

/** The keyboard shortcuts, by group (the help center's shortcuts tab). */
export function KeyboardTab() {
  return (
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
  );
}
