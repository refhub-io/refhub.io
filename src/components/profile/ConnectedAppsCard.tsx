// Connected apps (refhub-io/.netlify#102): chat apps (claude.ai, ChatGPT) the user approved on the
// consent page. Each is an API key made for that app, labelled "<name> via <host> (connected app)";
// disconnecting revokes it, and the app has to ask again.
import { useState } from 'react';
import { ExternalLink, Loader2 as LoadingIcon, Plug, Unplug } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { getMcpUrl, type ApiKeyRecord } from '@/lib/apiKeys';
import { describeConnectedApp } from '@/lib/connectedApps';
import { CHAT_APP_LISTINGS, type ChatAppListing } from '@/config/chatAppListings';


function accessOf(app: ApiKeyRecord) {
  const writes = app.scopes.includes('vaults:write');
  return `${writes ? 'read and write' : 'read only'}${app.scopes.includes('vaults:admin') ? ', manages vaults' : ''}`;
}

const when = (value: string | null) => (value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'never');

export function ConnectedAppsCard({ apps, onDisconnect, mcpUrl = getMcpUrl(), listings = CHAT_APP_LISTINGS }: {
  apps: ApiKeyRecord[];
  onDisconnect: (app: ApiKeyRecord) => Promise<void>;
  mcpUrl?: string;
  listings?: ChatAppListing[];
}) {
  const [target, setTarget] = useState<ApiKeyRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const targetName = target ? describeConnectedApp(target.label).name : '';

  async function confirm() {
    if (!target) return;
    setBusy(true);
    try {
      await onDisconnect(target);
      setTarget(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="min-w-0 rounded-xl border-2">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle className="font-mono text-base sm:text-xl">connected_apps</CardTitle>
        <CardDescription className="font-mono">chat apps you let into refhub. each has its own key; disconnect one and it has to ask again.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-4 pb-4 sm:px-6 sm:pb-6">
        {/* refhub's listings in each chat app's directory: links once live, pending until then */}
        <div className="flex flex-wrap gap-2">
          {listings.map(({ app, url }) => (url ? (
            <Button key={app} asChild variant="outline" size="sm" className="font-mono">
              <a href={url} title={url} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />add to {app}</a>
            </Button>
          ) : (
            <Button key={app} type="button" variant="outline" size="sm" className="font-mono" disabled title="refhub's listing is waiting for review; add it as a custom connector meanwhile">
              <ExternalLink className="h-4 w-4" />add to {app}<span className="text-xs text-muted-foreground">· pending review</span>
            </Button>
          )))}
        </div>
        {apps.length === 0 && (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border p-6 text-center sm:flex-row sm:text-left">
            <ProgressiveImage src="/assets/bibbi/curious.webp" sizes="64px" alt="" className="size-16 shrink-0 rounded-full" />
            <div className="min-w-0 space-y-1">
              <p className="font-mono text-sm text-foreground">// no_connected_apps</p>
              <p className="text-sm text-muted-foreground">add refhub as a connector in claude.ai or chatgpt with this address. you’ll come here to approve it.</p>
              <code className="block break-all rounded-md bg-secondary px-2 py-1 font-mono text-xs text-foreground">{mcpUrl}</code>
            </div>
          </div>
        )}
        {apps.map((app) => {
          const { name, host } = describeConnectedApp(app.label);
          return (
            <div key={app.id} className="flex flex-col gap-3 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Plug className="h-4 w-4 text-primary" />
                  <h3 className="font-mono text-sm text-foreground">{name}</h3>
                  {host && <Badge variant="outline" className="font-mono">{host}</Badge>}
                </div>
                <p className="text-xs text-muted-foreground">
                  {accessOf(app)} · {app.vaultIds.length === 0 ? 'every vault' : `${app.vaultIds.length} vault${app.vaultIds.length === 1 ? '' : 's'}`} · connected {when(app.createdAt)} · last used {when(app.lastUsedAt)}
                </p>
              </div>
              <Button
                type="button" variant="outline" size="sm"
                className="shrink-0 font-mono border-input text-destructive dark:text-rose-300 hover:bg-destructive/10 hover:text-destructive dark:hover:text-rose-200"
                onClick={() => setTarget(app)}
              >
                <Unplug className="h-4 w-4" />disconnect
              </Button>
            </div>
          );
        })}
      </CardContent>

      <AlertDialog open={Boolean(target)} onOpenChange={(open) => !open && setTarget(null)}>
        <AlertDialogContent className="border-2 bg-card/95 backdrop-blur-xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-mono text-xl text-destructive dark:text-rose-300">disconnect {targetName}?</AlertDialogTitle>
            <AlertDialogDescription className="font-mono text-sm">
              its key stops working right away. to use refhub there again, connect it again from the app.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="font-mono">cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-mono" disabled={busy} onClick={(event) => { event.preventDefault(); void confirm(); }}>
              {busy && <LoadingIcon className="h-4 w-4 animate-spin" />}disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
