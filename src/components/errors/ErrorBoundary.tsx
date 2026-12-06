import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isChunkLoadError, reloadForNewVersion } from '@/lib/chunkReload';
import { logger } from '@/lib/logger';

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
