import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isChunkLoadError, reloadForNewVersion } from '@/lib/chunkReload';
import { logger } from '@/lib/logger';
import { cn } from '@/lib/utils';
import { BIBBI_REACTIONS, BIBBI_REACTION_WIDTHS, BIBBI_TILE, type BibbiMood } from '@/components/bibbi/bibbiReactions';

// bibbi on the error screen, on the same pink tile as everywhere: melting for an error, a lightbulb for a
// new version. A plain <img> of the static files, not the app's image component: this screen can show
// because code failed to load. width and height reserve its size, so nothing moves when it arrives.
const CRASH: BibbiMood = 'overwhelmed-melting';
const NEW_VERSION: BibbiMood = 'lightbulb-idea';
const srcSetOf = (mood: BibbiMood) => [
  ...BIBBI_REACTION_WIDTHS.map((w) => `${BIBBI_REACTIONS[mood].replace('/assets/bibbi/', '/assets/responsive/bibbi/').replace(/\.webp$/, `-${w}.webp`)} ${w}w`),
  `${BIBBI_REACTIONS[mood]} 640w`,
].join(', ');

interface ErrorBoundaryProps {
  children: ReactNode;
  /** 'page' fills the screen (around the app); 'panel' fits inside a panel. */
  variant?: 'page' | 'panel';
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Catches a render error below it and shows a message with a reload button, instead of an empty
 * (black) screen. A code chunk from an older build reloads the page straight away, once.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logger.error('ErrorBoundary', error.message, info.componentStack);
    if (isChunkLoadError(error)) reloadForNewVersion();
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const outdated = isChunkLoadError(error);
    const panel = this.props.variant === 'panel';
    const mood = outdated ? NEW_VERSION : CRASH;
    return (
      <div
        role="alert"
        className={panel
          ? 'w-full h-full flex flex-col items-center justify-center gap-3 p-4 text-center font-mono text-xs text-muted-foreground'
          : 'min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center font-mono text-sm text-muted-foreground bg-background'}
      >
        <span data-bibbi-reaction={mood} className={cn(BIBBI_TILE, panel ? 'size-24' : 'mb-2 size-36')}>
          <img
            src={BIBBI_REACTIONS[mood]}
            srcSet={srcSetOf(mood)}
            sizes={panel ? '96px' : '144px'}
            width={panel ? 96 : 144}
            height={panel ? 96 : 144}
            alt=""
            className="size-full"
          />
        </span>
        <p className={panel ? 'font-bold text-foreground' : 'text-lg font-bold text-foreground'}>
          {outdated ? '// a_new_version_is_available' : '// something_went_wrong'}
        </p>
        <p>{outdated ? 'refhub was updated since this page loaded. reload to get the latest version.' : 'reload the page to try again.'}</p>
        <Button variant="outline" size="sm" className="font-mono" onClick={() => window.location.reload()}>
          <RotateCcw className="w-4 h-4 mr-1.5" />
          reload
        </Button>
      </div>
    );
  }
}
