import { CheckCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Proposal } from '@/lib/bibbi';
import type { VaultAudience } from '@/lib/bibbiVaults';
import { ProposalCard } from './ProposalCard';

/** The changes bibbi suggested in one reply, with "approve all" when two or more are waiting (visibility changes never count). */
export function ProposalGroup({ proposals, vaults, deciding, onDecide, onApproveAll }: {
  proposals: Proposal[];
  /** The user's vaults: names, and whether other members use them. Left out, cards name no vault. */
  vaults?: ReadonlyMap<string, VaultAudience>;
  deciding: string[];
  onDecide: (id: string, decision: 'approve' | 'reject') => void;
  onApproveAll: (ids: string[]) => void;
}) {
  const pending = proposals.filter((p) => p.status === 'pending').map((p) => p.id);
  // Who can see a vault is never changed in bulk: each visibility change is approved on its own.
  const bulk = proposals.filter((p) => p.status === 'pending' && p.kind !== 'visibility').map((p) => p.id);
  const anyBusy = pending.some((id) => deciding.includes(id));
  return (
    <div className="mt-2 space-y-2">
      {proposals.map((p) => (
        <ProposalCard
          key={p.id}
          proposal={p}
          vault={vaults && p.vault_id ? vaults.get(p.vault_id) ?? null : undefined}
          busy={deciding.includes(p.id)}
          onApprove={(id) => onDecide(id, 'approve')}
          onReject={(id) => onDecide(id, 'reject')}
        />
      ))}
      {bulk.length >= 2 && (
        <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2.5 font-mono text-xs" disabled={anyBusy} onClick={() => onApproveAll(bulk)}>
          <CheckCheck aria-hidden="true" className="size-3.5" />approve all ({bulk.length})
        </Button>
      )}
      {bulk.length >= 2 && bulk.length < pending.length && (
        <span className="ml-2 font-mono text-xs text-muted-foreground">// who can see the vault is approved on its own</span>
      )}
    </div>
  );
}
