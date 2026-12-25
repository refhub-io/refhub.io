import { useEffect, useRef, useState } from 'react';
import { Mail, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { avatarSeed } from '@/lib/avatarSeed';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { VaultShare } from '@/types/database';
import { useShareUserSearch } from '@/hooks/useShareUserSearch';
import type { ShareRole, UserSuggestion } from '@/hooks/useVaultShares';
import { OPTION_FOCUS, OPTION_HOVER } from '@/lib/optionHighlight';

interface VaultShareSectionProps {
  shares: VaultShare[];
  /** A share is being added. */
  adding: boolean;
  /** Searching for users to suggest: the dialog is open. */
  searchEnabled: boolean;
  userId: string | undefined;
  onAdd: (query: string, role: ShareRole, picked: UserSuggestion | null) => Promise<true | false | 'no_user'>;
  onRemove: (shareId: string) => void;
  onUpdateRole: (shareId: string, role: ShareRole) => void;
}

/** The vault settings' "share_with_users": find a refhub user, pick their role, and the people it's shared with. */
export function VaultShareSection({ shares, adding, searchEnabled, userId, onAdd, onRemove, onUpdateRole }: VaultShareSectionProps) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<UserSuggestion | null>(null);
  const [role, setRole] = useState<ShareRole>('viewer');
  const [error, setError] = useState('');
  // What the input showed right after a suggestion was picked.
  const pickedInputRef = useRef('');
  const search = useShareUserSearch({ query, enabled: searchEnabled, shares, userId });

  // Deselect once the input no longer shows what picking the suggestion put there.
  useEffect(() => {
    if (picked && query !== pickedInputRef.current) setPicked(null);
  }, [query, picked]);

  const pick = (profile: UserSuggestion) => {
    // A typed address stays as typed; otherwise the input shows who was picked.
    const nextInput = query.includes('@') ? query : profile.username || profile.display_name || query;
    pickedInputRef.current = nextInput;
    setPicked(profile);
    setQuery(nextInput);
    setError('');
    search.setOpen(false);
  };

  const add = async () => {
    const result = await onAdd(query, role, picked);
    if (result === 'no_user') {
      setError('// error no user found');
    } else if (result) {
      setQuery('');
      setPicked(null);
      setError('');
      search.setOpen(false);
      setRole('viewer');
    }
  };

  return (
    <div className="space-y-4 p-4 rounded-xl border-2 border-primary/30 bg-primary/5">
      <div className="flex items-center gap-2">
        <Users className="w-4 h-4 text-primary" />
        <Label className="font-semibold font-mono">share_with_users</Label>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap sm:flex-nowrap gap-2">
          <div className="relative basis-full sm:basis-0 sm:flex-1">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPicked(null);
                setError('');
              }}
              onFocus={() => {
                if (query.trim().length >= 2) search.setOpen(true);
              }}
              onBlur={() => window.setTimeout(() => search.setOpen(false), 120)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (query.trim() && !adding && !search.loading) void add();
                }
              }}
              placeholder="name, username, or email"
              className="pl-10 font-mono text-sm"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
            {search.open && (search.loading || search.suggestions.length > 0) && (
              <div className="absolute left-0 right-0 top-[calc(100%+0.25rem)] z-50 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md">
                {search.loading ? (
                  <div className="px-3 py-2 text-sm text-muted-foreground font-mono">loading_users…</div>
                ) : (
                  <div className="space-y-1">
                    <div className="px-2 py-1 text-xs uppercase tracking-wide text-muted-foreground font-mono">matching_users</div>
                    {search.suggestions.map((profile) => (
                      <button
                        key={profile.user_id}
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => pick(profile)}
                        className={`flex w-full flex-col rounded-sm px-2 py-2 text-left font-mono text-sm ${OPTION_HOVER} ${OPTION_FOCUS} focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none`}
                      >
                        <span className="truncate">
                          {profile.display_name || profile.username || 'unnamed_user'}
                        </span>
                        {profile.username && (
                          <span className="text-xs text-muted-foreground truncate">
                            @{profile.username}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <Select value={role} onValueChange={(value: ShareRole) => setRole(value)}>
            <SelectTrigger className="flex-1 sm:flex-none sm:w-[130px] font-mono text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="viewer" className="font-mono text-sm">
                👁️ viewer
              </SelectItem>
              <SelectItem value="editor" className="font-mono text-sm">
                ✏️ editor
              </SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            onClick={() => void add()}
            disabled={adding || !query.trim() || search.loading}
            className="font-mono"
          >
            add
          </Button>
        </div>
        {error ? (
          <p className="text-xs text-destructive font-mono">{error}</p>
        ) : (
          <p className="text-xs text-muted-foreground font-mono">
            // choose an existing refhub user; {role === 'viewer' ? 'can_view_publications' : 'can_view_and_edit_publications'}
          </p>
        )}
      </div>

      {shares.length > 0 && (
        <div className="space-y-2">
          {shares.map((share) => (
            <div
              key={share.id}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 p-3 rounded-lg bg-background/50 border border-border"
            >
              <div className="flex flex-1 basis-40 items-center gap-3 min-w-0">
                <ProfileAvatar name={avatarSeed({ display_name: share.shared_with_name, email: share.shared_with_email })} size={32} className="shrink-0 rounded-md" />
                <div className="flex flex-col min-w-0">
                  <span className="text-sm font-mono font-medium truncate">
                    {share.shared_with_name || 'Unknown User'}
                  </span>
                  {share.shared_with_email && (
                    <span className="text-xs text-muted-foreground font-mono truncate">
                      {share.shared_with_email}
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground/60 font-mono">
                    added {new Date(share.created_at).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric'
                    })}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 ml-auto">
                <Select
                  value={share.role || 'viewer'}
                  onValueChange={(value) => onUpdateRole(share.id, value as ShareRole)}
                >
                  <SelectTrigger className="w-[110px] h-7 font-mono text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="viewer" className="font-mono text-xs">
                      👁️ viewer
                    </SelectItem>
                    <SelectItem value="editor" className="font-mono text-xs">
                      ✏️ editor
                    </SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => onRemove(share.id)}
                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {shares.length === 0 && (
        <p className="text-center text-xs text-muted-foreground py-2 font-mono">
          // no users have access yet
        </p>
      )}
    </div>
  );
}
