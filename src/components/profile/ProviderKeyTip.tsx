import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { fetchProviderKeys } from '@/lib/providerKeys';
import { dismissKeyTip, keyTipDismissed, type KeyTipProvider } from '@/lib/keyTip';
import { cn } from '@/lib/utils';

const NAME: Record<KeyTipProvider, string> = { openalex: 'openalex', semantic_scholar: 'semantic scholar' };

/**
 * One line asking people who lean on refhub's shared key to add their own: faster for them, and it
 * leaves the shared one for others. Only without a key of their own, until dismissed (per provider).
 * `busy` when the shared limits are already biting. `anyKey`: a key for either provider counts (the
 * expand view uses both).
 */
export function ProviderKeyTip({ provider, busy = false, anyKey = false, testId, className }: {
  provider: KeyTipProvider;
  busy?: boolean;
  anyKey?: boolean;
  testId?: string;
  className?: string;
}) {
  const { user, session } = useAuth();
  const [ownKey, setOwnKey] = useState<boolean | null>(null);
  const [dismissed, setDismissed] = useState(() => (user ? keyTipDismissed(user.id, provider) : true));

  useEffect(() => {
    if (!session?.access_token || dismissed) return;
    let cancelled = false;
    fetchProviderKeys(session.access_token).then(
      ({ available, keys }) => {
        if (!cancelled) setOwnKey(!available || Boolean(anyKey ? keys.semantic_scholar || keys.openalex : keys[provider]));
      },
      () => { if (!cancelled) setOwnKey(true); }, // unknown: say nothing
    );
    return () => { cancelled = true; };
  }, [session?.access_token, provider, anyKey, dismissed]);

  if (ownKey !== false || dismissed) return null;
  return (
    <p data-testid={testId ?? `${provider}-key-tip`} className={cn('font-mono text-[11px] text-muted-foreground', className)}>
      {busy ? '// the shared provider limits are busy. ' : '// tip: '}
      {'add '}
      <Link to="/profile-edit?tab=api-keys" className="text-primary underline-offset-2 hover:underline">{`your own ${NAME[provider]} key`}</Link>
      {': faster for you, and it leaves the shared one for others. '}
      <button type="button" className="underline-offset-2 hover:text-foreground hover:underline" onClick={() => { if (user) dismissKeyTip(user.id, provider); setDismissed(true); }}>
        don&apos;t show again
      </button>
    </p>
  );
}
