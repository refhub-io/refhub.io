import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isChunkLoadError, reloadForNewVersion } from '@/lib/chunkReload';
import { logger } from '@/lib/logger';

// bibbi on the error screen: thinking for an error, an idea for a new version. A plain <img> of the
// static files, not the app's image component: this screen can show because code failed to load. width and
// height reserve its size, so nothing moves when it arrives.
const BIBBI = {
  thinking: { src: '/assets/bibbi/thinking.webp', srcSet: '/assets/responsive/bibbi/thinking-96.webp 96w, /assets/responsive/bibbi/thinking-160.webp 160w, /assets/responsive/bibbi/thinking-240.webp 240w, /assets/bibbi/thinking.webp 1024w' },
  idea: { src: '/assets/bibbi/idea.webp', srcSet: '/assets/responsive/bibbi/idea-96.webp 96w, /assets/responsive/bibbi/idea-160.webp 160w, /assets/responsive/bibbi/idea-240.webp 240w, /assets/responsive/bibbi/idea-320.webp 320w, /assets/bibbi/idea.webp 1024w' },
} as const;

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
    return (
      <div
        role="alert"
        className={panel
          ? 'w-full h-full flex flex-col items-center justify-center gap-3 p-4 text-center font-mono text-xs text-muted-foreground'
          : 'min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center font-mono text-sm text-muted-foreground bg-background'}
      >
        <img
          src={BIBBI[outdated ? 'idea' : 'thinking'].src}
          srcSet={BIBBI[outdated ? 'idea' : 'thinking'].srcSet}
          sizes={panel ? '64px' : '144px'}
          width={panel ? 64 : 144}
          height={panel ? 64 : 144}
          alt=""
          className={panel ? 'size-16 rounded-[36%] object-cover' : 'mb-2 size-36 rounded-[36%] object-cover'}
        />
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
