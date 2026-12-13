import { Globe, Lock, Users } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import type { VaultVisibility } from '@/hooks/useVaultSettingsForm';

const OPTIONS = [
  { value: 'private' as const, label: 'private', icon: Lock, description: 'only_you_can_access' },
  { value: 'protected' as const, label: 'protected', icon: Users, description: 'shared_with_specific_people' },
  { value: 'public' as const, label: 'public', icon: Globe, description: 'listed_in_the_codex' },
];

/** Private, protected or public; a fork can only be public. */
export function VaultVisibilityPicker({ value, onChange, isForkedVault }: {
  value: VaultVisibility;
  onChange: (value: VaultVisibility) => void;
  isForkedVault: boolean;
}) {
  return (
    <div className="space-y-3">
      <Label className="font-semibold font-mono">visibility</Label>
      <div className="grid grid-cols-3 gap-2">
        {OPTIONS.map((option) => {
          const Icon = option.icon;
          const isDisabled = isForkedVault && option.value !== 'public';
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => !isDisabled && onChange(option.value)}
              disabled={isDisabled}
              className={cn(
                "flex flex-col items-center gap-1.5 p-3 rounded-xl border-2 transition-all duration-200",
                "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border disabled:hover:text-muted-foreground disabled:pointer-events-none",
                value === option.value
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border hover:border-primary/50 text-muted-foreground hover:text-foreground",
                isDisabled && "cursor-not-allowed opacity-40 hover:border-border hover:text-muted-foreground"
              )}
            >
              <Icon className="w-4 h-4" />
              <span className="text-xs font-semibold font-mono">{option.label}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {isForkedVault
          ? 'forked_vaults_are_always_public'
          : OPTIONS.find((o) => o.value === value)?.description}
      </p>
    </div>
  );
}
