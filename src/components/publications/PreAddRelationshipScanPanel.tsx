import type { Vault } from '@/types/database';
import type { RelationshipSuggestion } from '@/lib/relationshipSuggestions';
import type { VaultScan } from '@/hooks/usePreAddRelationshipScan';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/loading';
import { RelationshipSuggestionsList } from './RelationshipSuggestionsList';

interface PreAddRelationshipScanPanelProps {
  /** The selected target vaults, in the picker's order. */
  vaults: Vault[];
  scans: Record<string, VaultScan>;
  scanning: boolean;
  stagedCount: number;
  onScan: () => void;
  onApprove: (vaultId: string, suggestion: RelationshipSuggestion) => void;
  onDismiss: (vaultId: string, suggestion: RelationshipSuggestion) => void;
}

/**
 * The library tab's pre-add relationship scan (#222). With one target vault it's a single list, as
 * before; with several, each vault's suggestions sit under its name, since a relation only links
 * papers within one vault.
 */
export function PreAddRelationshipScanPanel({ vaults, scans, scanning, stagedCount, onScan, onApprove, onDismiss }: PreAddRelationshipScanPanelProps) {
  const multi = vaults.length > 1;
  const scanned = vaults.filter((v) => scans[v.id]);
  return (
    <div className="space-y-2 rounded-lg border border-dashed border-border p-3" data-testid="pre-add-scan">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs text-muted-foreground font-mono">
          // scan_for_relationships
          {stagedCount > 0 && ` (${stagedCount} staged)`}
        </p>
        <Button type="button" variant="outline" size="sm" className="h-7 text-xs font-mono" disabled={scanning} onClick={onScan}>
          {scanning ? <LoadingSpinner size="xs" /> : multi ? `scan_${vaults.length}_vaults` : 'scan'}
        </Button>
      </div>

      {scanned.map((vault) => {
        const scan = scans[vault.id];
        return (
          <div key={vault.id} className="space-y-1" data-testid={`pre-add-scan-${vault.id}`}>
            {multi && (
              <p className="flex items-center gap-1.5 text-[11px] font-mono text-muted-foreground">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: vault.color ?? undefined }} aria-hidden />
                <span className="text-foreground">{vault.name}</span>
                <span>• {scan.suggestions.length}_found{scan.staged.length > 0 && ` • ${scan.staged.length}_staged`}</span>
              </p>
            )}
            {scan.suggestions.length > 0 ? (
              <RelationshipSuggestionsList
                suggestions={scan.suggestions}
                approvingKey={null}
                onApprove={(s) => onApprove(vault.id, s)}
                onDismiss={(s) => onDismiss(vault.id, s)}
              />
            ) : (
              scan.staged.length === 0 && <p className="text-[10px] text-muted-foreground font-mono">// no relationships found</p>
            )}
          </div>
        );
      })}

      {stagedCount > 0 && (
        <p className="text-[10px] text-muted-foreground font-mono">
          // will link {stagedCount} relationship{stagedCount === 1 ? '' : 's'} once added
        </p>
      )}
    </div>
  );
}
