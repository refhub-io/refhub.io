// The screens the vault page shows instead of a vault (#266, from VaultDetail): the access check
// failed, the vault isn't there (or is private), a request is pending, or the vault is protected.
import type { ReactNode } from 'react';
import { Clock, Lock, RefreshCw, Shield } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Vault } from '@/types/database';

function AccessScreen({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center space-y-6 p-8 max-w-md mx-4">
        {icon}
        <div>{children}</div>
      </div>
    </div>
  );
}

const primaryTile = (icon: ReactNode) => (
  <div className="w-20 h-20 rounded-2xl bg-gradient-primary flex items-center justify-center mx-auto shadow-lg">{icon}</div>
);

/** Where "back" goes: the dashboard when signed in, the home page otherwise. */
interface BackProps {
  signedIn: boolean;
  onBack: () => void;
}
const backLabel = (signedIn: boolean) => (signedIn ? 'back_to_dashboard' : 'back_to_home');

/** The access check itself failed (network, timeout): that says nothing about access, so retry. */
export function VaultAccessErrorScreen({ signedIn, onBack, onRetry }: BackProps & { onRetry: () => void }) {
  return (
    <AccessScreen icon={primaryTile(<RefreshCw className="w-10 h-10 text-white" />)}>
      <h1 className="text-2xl font-bold mb-2 font-mono">couldnt_check_access</h1>
      <p className="text-muted-foreground font-mono text-sm mb-4">
        // refhub_couldnt_verify_this_vault_right_now
      </p>
      <div className="flex gap-2 justify-center">
        <Button onClick={onRetry} className="font-mono">
          retry
        </Button>
        <Button variant="outline" onClick={onBack} className="font-mono">
          {backLabel(signedIn)}
        </Button>
      </div>
    </AccessScreen>
  );
}

/** The vault doesn't exist, or is private and not yours. */
export function VaultNotFoundScreen({ signedIn, onBack }: BackProps) {
  return (
    <AccessScreen icon={primaryTile(<Lock className="w-10 h-10 text-white" />)}>
      <h1 className="text-2xl font-bold mb-2 font-mono">vault_not_found</h1>
      <p className="text-muted-foreground font-mono text-sm mb-4">
        // this_vault_doesnt_exist_or_was_removed
      </p>
      <Button onClick={onBack} className="font-mono">
        {backLabel(signedIn)}
      </Button>
    </AccessScreen>
  );
}

/** The user asked for access and the owner hasn't answered yet. */
export function VaultRequestPendingScreen({ signedIn, onBack }: BackProps) {
  return (
    <AccessScreen
      icon={
        <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-yellow-500/20 to-orange-500/20 flex items-center justify-center mx-auto border-2 border-yellow-500/30">
          <Clock className="w-10 h-10 text-yellow-500" />
        </div>
      }
    >
      <h1 className="text-2xl font-bold mb-2 font-mono">request_pending</h1>
      <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-3 mb-4">
        <p className="font-mono text-sm text-yellow-600 dark:text-yellow-400">
          <span className="text-yellow-500 font-semibold">warn:</span> your access request is pending approval
        </p>
      </div>
      <p className="text-muted-foreground text-sm mb-6">
        the vault owner has been notified. you'll get access once they approve your request.
      </p>
      <Button variant="outline" onClick={onBack} className="font-mono">
        {backLabel(signedIn)}
      </Button>
    </AccessScreen>
  );
}

/** A protected vault: its name and description, and a way to ask for access. */
export function VaultRequestAccessScreen({
  vault, signedIn, onBack, hasPendingRequest, onRequest,
}: BackProps & { vault: Vault; hasPendingRequest: boolean; onRequest: () => void }) {
  return (
    <AccessScreen
      icon={
        <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-orange-500/20 to-amber-500/20 flex items-center justify-center mx-auto border-2 border-orange-500/30">
          <Shield className="w-10 h-10 text-orange-500" />
        </div>
      }
    >
      <h1 className="text-2xl font-bold mb-2 font-mono">{vault.name}</h1>
      {vault.description && (
        <p className="text-muted-foreground font-mono text-sm mb-2">
          // {vault.description.toLowerCase()}
        </p>
      )}
      <div className="bg-orange-500/10 border border-orange-500/30 rounded-lg p-3 mb-6">
        <p className="font-mono text-sm text-orange-600 dark:text-orange-400">
          <span className="text-orange-500 font-semibold">info:</span> this vault is protected. request access to view its contents.
        </p>
      </div>
      <div className="flex flex-col gap-3">
        <Button
          onClick={onRequest}
          disabled={hasPendingRequest}
          variant={hasPendingRequest ? 'secondary' : 'glow'}
          className="w-full font-mono transition-all"
        >
          {!signedIn ? 'sign_in_to_request_access' : hasPendingRequest ? 'request_pending' : 'request_access'}
        </Button>
        <Button variant="outline" onClick={onBack} className="w-full font-mono">
          {backLabel(signedIn)}
        </Button>
      </div>
    </AccessScreen>
  );
}

/** A fallback: access granted but no vault to show. It shouldn't happen. */
export function VaultAccessDeniedScreen({ signedIn, onBack }: BackProps) {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center space-y-6 p-8">
        <Lock className="w-12 h-12 mx-auto text-muted-foreground" />
        <p className="text-muted-foreground font-mono">access_denied</p>
        <Button variant="outline" onClick={onBack}>
          {backLabel(signedIn)}
        </Button>
      </div>
    </div>
  );
}
