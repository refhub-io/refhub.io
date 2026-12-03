import { useAuth } from './useAuth';
import { forkVault as forkVaultLib, getVaultForkInfo, getVaultForkCount } from '@/lib/vaultFork';
import { Vault } from '@/types/database';
import { showToast } from '@/lib/toast';

export function useVaultFork() {
  const { user } = useAuth();

  /**
   * Fork a vault. Returns the new vault id on success, null on failure.
   */
  const forkVault = async (originalVault: Vault): Promise<string | null> => {
    if (!user) {
      showToast({
        title: 'sign_in_required',
        description: 'Please sign in to fork this vault.',
        severity: 'error',
      });
      return null;
    }

    try {
      const newVaultId = await forkVaultLib(originalVault.id, user);
      showToast({ title: 'vault forked — published to your public vaults' });
      return newVaultId;
    } catch (error) {
      showToast({
        title: 'fork_failed',
        description: (error as Error).message,
        severity: 'error',
      });
      return null;
    }
  };

  return {
    forkVault,
    getForkedFrom: (vaultId: string) =>
      getVaultForkInfo(vaultId).then(info => info.forkedFrom),
    getForkCount: getVaultForkCount,
  };
}
