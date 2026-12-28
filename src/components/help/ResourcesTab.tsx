import { ExternalLink } from 'lucide-react';
import { resources } from '@/config/resources';

/** refhub's repositories and tools (the help center's resources tab). */
export function ResourcesTab() {
  return (
    <div className="space-y-3 p-6">
      {resources.map((resource) => (
        <a
          key={resource.url}
          href={resource.url}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/60 px-4 py-3 backdrop-blur-sm transition-colors hover:border-primary/40 hover:bg-card/90"
        >
          <div className="min-w-0">
            <p className="font-mono text-sm font-semibold text-foreground">{resource.name}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{resource.description}</p>
          </div>
          <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
        </a>
      ))}
    </div>
  );
}
