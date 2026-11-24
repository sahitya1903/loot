import {
  getLoot,
  getMyBusiness,
  isLootEditable,
  queryKeys,
  updateLoot,
} from '@loot/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { LootForm } from '@/components/LootForm';
import { StateView } from '@/components/ui';
import { errorMessage } from '@/lib/errors';

// The new-loot form filled in with the loot as it is; only what changed is sent.
export default function EditLoot() {
  const { id } = useLocalSearchParams();
  const queryClient = useQueryClient();
  const business = useQuery({
    queryKey: queryKeys.business.mine(),
    queryFn: getMyBusiness,
  });
  const loot = useQuery({
    queryKey: queryKeys.loot.detail(id),
    queryFn: () => getLoot({ lootId: id }),
  });

  if (business.isPending || loot.isPending) return <StateView loading />;
  const failed = business.error ?? loot.error;
  if (failed) {
    return (
      <StateView
        error
        message={errorMessage(failed)}
        onAction={() =>
          business.isError ? business.refetch() : loot.refetch()
        }
      />
    );
  }

  const current = loot.data.loot;
  if (current.businessId !== business.data.business.businessId) {
    return (
      <StateView
        title="Can’t edit this loot"
        message="Only the business that posted this loot can edit it."
      />
    );
  }
  if (!isLootEditable(current)) {
    return (
      <StateView
        title="Can’t edit this loot"
        message="Expired and archived loot can’t be edited. Create a new one instead."
      />
    );
  }

  return (
    <LootForm
      branches={business.data.business.branchLocations}
      loot={current}
      actions={[{ key: 'save', title: 'Save changes' }]}
      onSubmit={async (changes) => {
        await updateLoot({ lootId: current.id, ...changes });
        queryClient.invalidateQueries({
          queryKey: queryKeys.loot.detail(current.id),
        });
        queryClient.invalidateQueries({ queryKey: ['business'] });
        queryClient.invalidateQueries({ queryKey: ['feed'] });
        router.back();
      }}
    />
  );
}
