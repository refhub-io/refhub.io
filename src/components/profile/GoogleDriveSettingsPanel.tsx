import { useEffect, useRef, useState } from 'react';
import { useSessionToken } from '@/hooks/useSessionToken';
import { Check, ExternalLink, FolderSync, HardDrive, Link2, Loader2 as LoadingIcon, Shield, Unplug } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { showError, showSuccess } from '@/lib/toast';
import {
  disconnectGoogleDrive,
  ensureGoogleDriveFolder,
  fetchGoogleDriveStatus,
  GoogleDriveStatus,
  startGoogleDriveLink,
} from '@/lib/googleDrive';

const DESCRIPTION = (
  <>
    refhub keeps google credentials on the backend and writes pdfs into a managed drive folder named
    <span className="text-primary"> refhub</span>.
  </>
);

interface GoogleDriveSettingsPanelProps {
  accessToken: string | undefined;
}

function formatTimestamp(value: string | null) {
  if (!value) return 'not_recorded';

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function getFolderStatusTone(status: GoogleDriveStatus['folderStatus']) {
  if (status === 'ready') return 'default';
  if (status === 'error') return 'destructive';
  return 'secondary';
}

export function GoogleDriveSettingsPanel({ accessToken }: GoogleDriveSettingsPanelProps) {
  const [status, setStatus] = useState<GoogleDriveStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState<'connect' | 'ensure' | 'disconnect' | null>(null);
  const driveFeedbackRef = useRef<HTMLDivElement>(null);
  const { tokenRef, hasToken } = useSessionToken(accessToken);

  useEffect(() => {
    const token = tokenRef.current;
    if (!token) {
      setLoading(false);
      return;
    }

    let live = true;
    const load = async () => {
      setLoading(true);
      try {
        const next = await fetchGoogleDriveStatus(token);
        if (live) setStatus(next);
      } catch (error) {
        if (live) showError('failed to load google drive status', (error as Error).message, { source: driveFeedbackRef });
      } finally {
        if (live) setLoading(false);
      }
    };

    void load();
    return () => { live = false; };
  }, [hasToken, tokenRef]);

  const handleConnect = async () => {
    if (!accessToken) return;

    setAction('connect');
    try {
      const returnTo = `${window.location.origin}/profile-edit?tab=storage`;
      const authorizationUrl = await startGoogleDriveLink(accessToken, returnTo);
      window.location.assign(authorizationUrl);
    } catch (error) {
      showError('failed to start google drive link', (error as Error).message, { source: driveFeedbackRef });
      setAction(null);
    }
  };

  const handleEnsureFolder = async () => {
    if (!accessToken) return;

    setAction('ensure');
    try {
      const nextStatus = await ensureGoogleDriveFolder(accessToken);
      setStatus(nextStatus);
      showSuccess('drive folder ready', `${nextStatus.folderName || 'refhub'} is available for pdf storage.`, { source: driveFeedbackRef });
    } catch (error) {
      showError('failed to prepare drive folder', (error as Error).message, { source: driveFeedbackRef });
    } finally {
      setAction(null);
    }
  };

  const handleDisconnect = async () => {
    if (!accessToken) return;

    setAction('disconnect');
    try {
      setStatus(await disconnectGoogleDrive(accessToken));
      showSuccess('google drive disconnected', undefined, { source: driveFeedbackRef });
    } catch (error) {
      showError('failed to disconnect google drive', (error as Error).message, { source: driveFeedbackRef });
    } finally {
      setAction(null);
    }
  };

  if (!accessToken) {
    return (
      <Alert className="border-border bg-muted/50 text-muted-foreground [&>svg]:text-primary">
        <Shield className="h-4 w-4 text-primary" />
        <AlertTitle className="font-mono text-sm text-foreground">session_required</AlertTitle>
        <AlertDescription className="font-mono text-xs sm:text-sm">
          sign in again before managing google drive storage.
        </AlertDescription>
      </Alert>
    );
  }

  // While the status loads: the loaded card's own shape, shimmering, so nothing moves when it arrives.
  if (loading) {
    return (
      <div className="space-y-6">
        <Card role="status" aria-busy="true" className="min-w-0 rounded-xl border-2">
          <span className="sr-only">loading drive link status</span>
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="font-mono text-base sm:text-xl">google_drive_storage</CardTitle>
            <CardDescription className="font-mono text-sm text-muted-foreground">
              {DESCRIPTION}
            </CardDescription>
          </CardHeader>
          <CardContent className="px-4 pb-4 sm:px-6 sm:pb-6 space-y-5">
            {/* each the height of what loads (measured at 390 px and on desktop), so nothing moves */}
            <div className="flex flex-wrap items-center gap-3"><Skeleton className="h-[22px] w-24 rounded-full" /></div>
            <Skeleton className="h-[8.625rem] w-full rounded-lg md:h-[6.125rem]" />
            <div className="grid gap-4 md:grid-cols-2">
              <Skeleton className="h-[6.375rem] w-full rounded-xl md:h-[5.125rem]" />
              <Skeleton className="h-[5.125rem] w-full rounded-xl" />
            </div>
            <Separator />
            <Skeleton className="h-11 w-56 rounded-xl" />
            <Skeleton className="h-12 w-64 md:h-8" />
          </CardContent>
        </Card>
      </div>
    );
  }

  const currentStatus = status ?? {
    linked: false,
    scope: 'https://www.googleapis.com/auth/drive.file',
    folderStatus: 'unlinked' as const,
    folderId: null,
    folderName: null,
    googleDriveEmail: null,
    lastLinkedAt: null,
    lastCheckedAt: null,
    lastError: null,
  };

  return (
    <div className="space-y-6">
      <Card className="min-w-0 rounded-xl border-2">
        <CardHeader className="p-4 sm:p-6">
          <CardTitle className="font-mono text-base sm:text-xl">google_drive_storage</CardTitle>
          <CardDescription className="font-mono text-sm text-muted-foreground">
            {DESCRIPTION}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-4 pb-4 sm:px-6 sm:pb-6 space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant={currentStatus.linked ? 'default' : 'secondary'} className="font-mono">
              {currentStatus.linked ? 'linked' : 'not_linked'}
            </Badge>
            {currentStatus.folderStatus !== 'unlinked' && (
              <Badge variant={getFolderStatusTone(currentStatus.folderStatus)} className="font-mono">
                {currentStatus.folderStatus}
              </Badge>
            )}
          </div>

          <Alert className="border-border bg-muted/50 text-muted-foreground [&>svg]:text-primary">
            <Shield className="h-4 w-4 text-primary" />
            <AlertTitle className="font-mono text-sm text-foreground">least_privilege_scope</AlertTitle>
            <AlertDescription className="font-mono text-xs sm:text-sm">
              refhub requests <span className="text-primary">drive.file</span> only. it can manage files it creates
              inside the linked folder, without exposing google tokens to the frontend or extension.
            </AlertDescription>
          </Alert>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-border bg-muted/50 p-4">
              <div className="mb-2 flex items-center gap-2 font-mono text-sm text-foreground">
                <HardDrive className="h-4 w-4 text-primary" />
                link_status
              </div>
              <p className="font-mono text-sm text-muted-foreground">
                {currentStatus.linked
                  ? `linked_at ${formatTimestamp(currentStatus.lastLinkedAt)}`
                  : 'connect google drive to store pdfs in your drive.'}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-muted/50 p-4">
              <div className="mb-2 flex items-center gap-2 font-mono text-sm text-foreground">
                <Link2 className="h-4 w-4 text-primary" />
                target_folder
              </div>
              <p className="font-mono text-sm text-muted-foreground">
                {currentStatus.folderName
                  ? `${currentStatus.folderName} (${currentStatus.folderId})`
                  : currentStatus.linked
                    ? 'prepare the refhub folder to start saving pdfs.'
                    : 'no drive folder is linked yet.'}
              </p>
            </div>
          </div>

          {currentStatus.lastError ? (
            <Alert className="border-destructive/40 bg-destructive/5 text-muted-foreground">
              <FolderSync className="h-4 w-4 text-destructive" />
              <AlertTitle className="font-mono text-sm text-foreground">folder_sync_issue</AlertTitle>
              <AlertDescription className="font-mono text-xs sm:text-sm">
                {currentStatus.lastError}
              </AlertDescription>
            </Alert>
          ) : null}

          <Separator />

          <div ref={driveFeedbackRef} data-quoterm-anchor="account-storage" className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Button
              type="button"
              variant="glow"
              className="h-auto min-h-11 whitespace-normal font-mono"
              onClick={() => void handleConnect()}
              disabled={action !== null}
            >
              {action === 'connect' ? <LoadingIcon className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />}
              {currentStatus.linked ? 'reconnect google drive' : 'connect google drive'}
            </Button>
            {currentStatus.linked && (
              <>
                {currentStatus.folderStatus === 'ready' ? (
                  <div className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-neon-green bg-neon-green/10 px-4 font-mono text-sm text-neon-green">
                    <Check className="h-4 w-4" />
                    folder prepared
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto min-h-11 whitespace-normal font-mono"
                    onClick={() => void handleEnsureFolder()}
                    disabled={action !== null}
                  >
                    {action === 'ensure' ? <LoadingIcon className="h-4 w-4 animate-spin" /> : <FolderSync className="h-4 w-4" />}
                    prepare refhub folder
                  </Button>
                )}
                <Button
                  type="button"
                  variant="destructive"
                  className="h-auto min-h-11 whitespace-normal font-mono"
                  onClick={() => void handleDisconnect()}
                  disabled={action !== null}
                >
                  {action === 'disconnect' ? <LoadingIcon className="h-4 w-4 animate-spin" /> : <Unplug className="h-4 w-4" />}
                  unlink drive
                </Button>
              </>
            )}
          </div>

          <div className="font-mono text-xs text-muted-foreground">
            scope: {currentStatus.scope}
            <br />
            last folder check: {formatTimestamp(currentStatus.lastCheckedAt)}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
