import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { KbdHint } from '@/components/ui/KbdHint';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

/**
 * A secondary action in the vault header (analytics, settings, tags, duplicates). Below lg it lives
 * in the ⋮ menu instead; from lg it is an icon with a tooltip, and its label and shortcut show only
 * from 1800px, where they fit beside the sidebar without squeezing the vault's name.
 */
export const ToolbarAction = forwardRef<HTMLButtonElement, {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
} & ComponentPropsWithoutRef<typeof Button>>(({ icon: Icon, label, shortcut, className, ...props }, ref) => (
  // its own provider, so it works outside the app's (tests, isolated renders)
  <TooltipProvider delayDuration={300}>
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          ref={ref}
          variant="outline"
          aria-label={label}
          className={cn('hidden h-9 w-9 p-0 font-mono lg:inline-flex min-[1800px]:w-auto min-[1800px]:px-3', className)}
          {...props}
        >
          <Icon className="h-4 w-4 min-[1800px]:mr-2" />
          <span data-label className="hidden min-[1800px]:inline">{label}</span>
          {shortcut && <KbdHint shortcut={shortcut} size="xs" className="ml-2 hidden min-[1800px]:inline-flex" />}
        </Button>
      </TooltipTrigger>
      <TooltipContent className="font-mono text-xs min-[1800px]:hidden">
        {label}
        {shortcut && <KbdHint shortcut={shortcut} size="xs" className="ml-2" />}
      </TooltipContent>
    </Tooltip>
  </TooltipProvider>
));
ToolbarAction.displayName = 'ToolbarAction';
