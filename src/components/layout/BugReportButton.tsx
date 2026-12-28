import { Bug, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useNewVersion } from '@/hooks/useNewVersion';

export function BugReportButton({ inline = false }: { inline?: boolean }) {
  // A newer build was deployed: the version pill becomes a reload button. It never reloads on its
  // own, so nothing typed is lost (src/lib/versionCheck.ts).
  const newVersion = useNewVersion();
  const updateTitle = newVersion ? `refhub was updated to v${newVersion}. reload to get it.` : undefined;
  const handleBugReport = () => {
    const issueUrl = new URL('https://github.com/velitchko/refhub.io/issues/new');
    issueUrl.searchParams.set('template', 'bug_report.md');
    issueUrl.searchParams.set(
      'body',
      [
        '**App version**',
        `v${__APP_VERSION__}`,
        '',
        '**Describe the bug**',
        'A clear and concise description of what the bug is.',
      ].join('\n'),
    );

    window.open(issueUrl.toString(), '_blank', 'noopener,noreferrer');
  };

  if (inline) {
    if (newVersion) {
      return (
        <Button variant="ghost" onClick={() => window.location.reload()} title={updateTitle} className="w-full justify-start px-3 font-mono text-xs text-primary">
          <RotateCcw className="mr-2 size-4" />
          update_available
          <span className="ml-auto">reload</span>
        </Button>
      );
    }
    return (
      <Button variant="ghost" onClick={handleBugReport} className="w-full justify-start px-3 font-mono text-xs text-muted-foreground">
        <Bug className="mr-2 size-4" />
        report_bug
        <span className="ml-auto">v{__APP_VERSION__}</span>
      </Button>
    );
  }

  return (
    <div className="bug-report pointer-events-none fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-40 sm:bottom-6 sm:right-6">
      <div className="flex flex-col items-end gap-2 pointer-events-auto">
        {newVersion ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.location.reload()}
            title={updateTitle}
            // phones: a taller pill with just the icon and "update"; desktop: the full label
            className="update-available h-10 gap-2 rounded-full border-primary/50 bg-background/95 px-4 font-mono text-xs text-primary shadow-lg backdrop-blur-sm hover:bg-primary/10 lg:h-auto lg:gap-1.5 lg:px-2.5 lg:py-0.5 lg:text-[10px]"
          >
            <RotateCcw className="size-4 lg:size-3" />
            <span className="lg:hidden">update</span>
            <span className="hidden lg:inline">update_available · reload</span>
          </Button>
        ) : (
          <Badge
            variant="outline"
            className="gap-1 border-primary/30 bg-background/95 font-mono text-xs text-primary backdrop-blur-sm"
          >
            <span className="text-[10px]">v{__APP_VERSION__}</span>
          </Badge>
        )}
        <Button
          onClick={handleBugReport}
          size="icon"
          variant="outline"
          className="bug-report-button group h-11 w-11 rounded-full border-primary/30 bg-background/95 shadow-lg backdrop-blur-sm transition-all duration-200 hover:border-primary/50 hover:bg-primary/5 hover:shadow-xl"
          title="report a bug or request a feature"
          aria-label="Report a bug or request a feature"
        >
          <Bug className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-primary" />
        </Button>
      </div>
    </div>
  );
}
