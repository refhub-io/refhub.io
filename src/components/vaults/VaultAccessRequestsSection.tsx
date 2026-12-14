import type { Ref } from 'react';
import { Bell, Check, Mail, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { AccessRequest } from '@/hooks/useIncomingAccessRequests';
import type { ShareRole } from '@/hooks/useVaultShares';

interface VaultAccessRequestsSectionProps {
  requests: AccessRequest[];
  /** The role each request would be approved with. */
  roles: Record<string, ShareRole>;
  onRoleChange: (requestId: string, role: ShareRole) => void;
  /** Highlighted: the request a notification opened the dialog on. */
  selectedId: string | null;
  onApprove: (request: AccessRequest, role: ShareRole) => void;
  onReject: (request: AccessRequest) => void;
  onRefresh: () => void;
  /** The header's "n pending" button scrolls here. */
  sectionRef?: Ref<HTMLDivElement>;
}

/**
 * The vault settings' pending access requests: approve each with a role, or reject it. Its buttons
 * are type="button": the section sits inside the settings form, and a plain button there submits it.
 */
export function VaultAccessRequestsSection({ requests, roles, onRoleChange, selectedId, onApprove, onReject, onRefresh, sectionRef }: VaultAccessRequestsSectionProps) {
  return (
    <div ref={sectionRef} className="space-y-2 p-4 rounded-xl border-2 border-purple-400/30 bg-purple-400/5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-purple-400" />
          <Label className="font-semibold font-mono text-purple-300">access_requests</Label>
          {requests.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-purple-500/20 text-purple-300 text-xs font-mono">{requests.length}</span>
          )}
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={onRefresh} className="font-mono text-purple-400 hover:text-purple-300">refresh</Button>
      </div>

      <div className="flex flex-col gap-2">
        {requests.length === 0 ? (
          <div className="text-sm text-muted-foreground font-mono">no_requests</div>
        ) : (
          requests.map((r) => (
            <div
              id={`access_req_${r.id}`}
              key={r.id}
              className={`flex items-center justify-between gap-4 p-2 rounded-lg border ${selectedId === r.id ? 'border-purple-400/50 bg-purple-500/10' : 'bg-background/50 border-border'}`}
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-md bg-muted flex items-center justify-center">
                  <Mail className="w-4 h-4" />
                </div>
                <div className="text-sm">
                  <div className="font-semibold">{r.display_name}</div>
                  <div className="text-xs text-muted-foreground">{r.requester_email || ''}</div>
                  <div className="text-xs text-muted-foreground font-mono">requested: {r.requested_role === 'editor' ? 'write (editor)' : 'read (viewer)'}</div>
                  <div className="text-xs text-muted-foreground">{r.created_at ? new Date(r.created_at).toLocaleString() : ''}</div>
                  {r.note && <div className="text-xs mt-1">{r.note}</div>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Select
                  value={roles[r.id] || 'viewer'}
                  onValueChange={(val) => onRoleChange(r.id, val as ShareRole)}
                >
                  <SelectTrigger className="w-[110px] h-7 font-mono text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="viewer" className="font-mono text-xs">👁️ read (viewer)</SelectItem>
                    <SelectItem value="editor" className="font-mono text-xs">✏️ write (editor)</SelectItem>
                  </SelectContent>
                </Select>
                <Button type="button" size="sm" aria-label={`approve ${r.display_name}`} onClick={() => onApprove(r, roles[r.id] || 'viewer')}><Check /></Button>
                <Button type="button" size="sm" variant="destructive" aria-label={`reject ${r.display_name}`} onClick={() => onReject(r)}><Trash2 /></Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
