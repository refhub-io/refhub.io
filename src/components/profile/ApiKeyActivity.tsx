import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { API_KEY_ACTIVITY_LIMIT, fetchApiKeyActivity } from '@/lib/apiKeyActivity';
import { cn, formatTimeAgo } from '@/lib/utils';

interface ApiKeyActivityProps {
  keyId: string;
  userId: string;
  accessToken: string;
}

/** A response status's color: success green, redirects muted, client errors orange, server errors red. */
function statusClass(status: number) {
  if (status >= 500) return 'text-destructive';
  if (status >= 400) return 'text-neon-orange';
  if (status >= 300) return 'text-muted-foreground';
  return 'text-neon-green';
}

/**
 * One API key's most recent requests (#271), loaded when it's opened: whether the key is in use,
 * and anything unexpected, before revoking it.
 */
export function ApiKeyActivity({ keyId, userId, accessToken }: ApiKeyActivityProps) {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['api-key-activity', userId, keyId],
    queryFn: () => fetchApiKeyActivity(accessToken, keyId),
    staleTime: 30_000,
    retry: false,
  });

  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3" data-testid="api-key-activity">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-xs text-muted-foreground">
          // recent_requests
          {data && data.total > 0 && ` • ${Math.min(data.entries.length, data.total)}_of_${data.total}`}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 font-mono text-xs"
          onClick={() => void refetch()}
          disabled={isFetching}
          aria-label="refresh recent requests"
        >
          <RefreshCw className={cn('h-3 w-3', isFetching && 'animate-spin')} />
          refresh
        </Button>
      </div>

      {isLoading && <p className="font-mono text-xs text-muted-foreground">// loading recent requests...</p>}
      {error && !isLoading && (
        <p className="font-mono text-xs text-destructive">// failed to load recent requests: {(error as Error).message}</p>
      )}
      {data && data.entries.length === 0 && <p className="font-mono text-xs text-muted-foreground">// no requests yet</p>}
      {data && data.entries.length > 0 && (
        <ol className="space-y-1">
          {data.entries.map((entry) => (
            <li key={entry.id} className="flex items-center gap-3 font-mono text-xs">
              <span className="w-14 shrink-0 text-foreground">{entry.method.toLowerCase()}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground" title={entry.path}>{entry.path}</span>
              <span className={cn('w-8 shrink-0 text-right', statusClass(entry.status))}>{entry.status}</span>
              <span className="w-20 shrink-0 text-right text-muted-foreground" title={new Date(entry.createdAt).toLocaleString()}>
                {formatTimeAgo(entry.createdAt)}
              </span>
            </li>
          ))}
        </ol>
      )}
      {data && data.total > API_KEY_ACTIVITY_LIMIT && (
        <p className="font-mono text-xs text-muted-foreground">// showing_the_latest_{API_KEY_ACTIVITY_LIMIT}</p>
      )}
    </div>
  );
}
