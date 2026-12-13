import { useEffect, useState } from 'react';
import { fetchGoogleDriveStatus, type GoogleDriveStatus } from '@/lib/googleDrive';

export interface GoogleDriveUploadState {
  /** Drive is linked and its refhub folder is ready: PDFs can be uploaded. */
  ready: boolean;
  /** Checking the setup. */
  loading: boolean;
  /** Why uploads aren't possible yet, and what to do; empty when they are. */
  setupHint: string;
}

/**
 * Whether the signed-in user can upload PDFs to Google Drive, checked each time `enabled` turns on
 * (the paper dialog opening), with the access token the check needs.
 */
export function useGoogleDriveStatus(enabled: boolean, accessToken: string | undefined): GoogleDriveUploadState {
  const [status, setStatus] = useState<GoogleDriveStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!enabled || !accessToken) {
      setStatus(null);
      setError('');
      setLoading(false);
      return;
    }

    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const next = await fetchGoogleDriveStatus(accessToken);
        if (!cancelled) setStatus(next);
      } catch (err) {
        if (!cancelled) {
          setStatus(null);
          setError((err as Error).message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [enabled, accessToken]);

  const ready = Boolean(status?.linked && status.folderStatus === 'ready');
  const setupHint = !accessToken
    ? 'sign in again before uploading PDFs to Google Drive.'
    : loading
      ? 'checking Google Drive setup...'
      : error
        ? 'could not verify Google Drive setup. Open settings > storage and reconnect Google Drive.'
        : !status?.linked
          ? 'connect Google Drive in profile settings > storage to upload PDFs.'
          : status.folderStatus !== 'ready'
            ? 'prepare the refhub Drive folder in profile settings > storage before uploading PDFs.'
            : '';
  return { ready, loading, setupHint };
}
