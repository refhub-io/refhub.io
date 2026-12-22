import { CheckCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Proposal } from '@/lib/bibbi';
import { ProposalCard } from './ProposalCard';

/** The changes bibbi suggested in one reply, with "approve all" when two or more are waiting. */
export function ProposalGroup({ proposals, sharedVaultIds, deciding, onDecide, onApproveAll }: {
  proposals: Proposal[];
  /** Vaults other people use too: a star or status change there applies for everyone. */
  sharedVaultIds?: ReadonlySet<string>;
  deciding: string[];
  onDecide: (id: string, decision: 'approve' | 'reject') => void;
  onApproveAll: (ids: string[]) => void;
}) {
  const pending = proposals.filter((p) => p.status === 'pending').map((p) => p.id);
  const anyBusy = pending.some((id) => deciding.includes(id));
  return (
    <div className="mt-2 space-y-2">
      {proposals.map((p) => (
        <ProposalCard
          key={p.id}
          proposal={p}
          sharedVault={Boolean(p.vault_id && sharedVaultIds?.has(p.vault_id))}
          busy={deciding.includes(p.id)}
          onApprove={(id) => onDecide(id, 'approve')}
          onReject={(id) => onDecide(id, 'reject')}
        />
      ))}
      {pending.length >= 2 && (
        <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2.5 font-mono text-xs" disabled={anyBusy} onClick={() => onApproveAll(pending)}>
          <CheckCheck aria-hidden="true" className="size-3.5" />approve all ({pending.length})
        </Button>
      )}
    </div>
  );
}
