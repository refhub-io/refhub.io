import { useEffect, useState } from 'react';
import { watchForNewVersion } from '@/lib/versionCheck';

/**
 * The version of a newer refhub build once one is deployed, else null. Production builds only:
 * the dev server writes no version.json.
 */
export function useNewVersion(): string | null {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    return watchForNewVersion(__APP_VERSION__, setVersion);
  }, []);
  return version;
}
