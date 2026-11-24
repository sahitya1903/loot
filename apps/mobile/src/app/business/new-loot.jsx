import { createLoot, getMyBusiness, queryKeys } from '@loot/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { LootForm } from '@/components/LootForm';
import { StateView } from '@/components/ui';
import { errorMessage } from '@/lib/errors';

export default function NewLoot() {
  const queryClient = useQueryClient();
  const business = useQuery({
    queryKey: queryKeys.business.mine(),
    queryFn: getMyBusiness,
  });

  if (business.isPending) return <StateView loading />;
  if (business.isError) {
    return (
      <StateView
        error
        message={errorMessage(business.error)}
        onAction={() => business.refetch()}
      />
    );
  }

  return (
    <LootForm
      branches={business.data.business.branchLocations}
      actions={[
        { key: 'active', title: 'Publish now' },
        { key: 'draft', title: 'Save as draft' },
      ]}
      onSubmit={async (body, status) => {
        // Send the raw body: the API parses it with the same schema.
        const { loot } = await createLoot({ ...body, status });
        queryClient.invalidateQueries({ queryKey: ['business'] });
        queryClient.invalidateQueries({ queryKey: ['feed'] });
        router.replace(`/loot/${loot.id}`);
      }}
    />
  );
}
