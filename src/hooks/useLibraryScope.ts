import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useVaults } from '@/hooks/useVaults';
import { fetchLibraryTags } from '@/lib/libraryPaging';
import type { Tag } from '@/types/database';

const NO_TAGS: Tag[] = [];

/**
 * What a page listing the user's papers needs besides the papers (#295): their vaults with the
 * roles shared ones give, and the tags in scope. The papers come a page at a time (usePagedLibrary).
 */
export function useLibraryScope() {
  const { user } = useAuth();
  const vaultsData = useVaults();
  const ownedIds = vaultsData.ownedVaults.map((v) => v.id);
  const sharedIds = vaultsData.sharedVaults.map((v) => v.id);
  const tagsQuery = useQuery({
    queryKey: ['library-tags', user?.id, ownedIds.join(','), sharedIds.join(',')],
    queryFn: () => fetchLibraryTags(supabase, { userId: user!.id, ownedVaults: vaultsData.ownedVaults, sharedVaultIds: sharedIds }),
    enabled: !!user && !vaultsData.loading,
  });
  return {
    ...vaultsData,
    tags: tagsQuery.data ?? NO_TAGS,
    loading: vaultsData.loading || tagsQuery.isLoading,
  };
}
