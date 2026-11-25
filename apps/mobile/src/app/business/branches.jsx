import {
  addBranch,
  checkBranchForm,
  emptyBranchForm,
  getMyBusiness,
  queryKeys,
  removeBranch,
} from '@loot/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BranchFields } from '@/components/BranchFields';
import { Banner, Button, StateView } from '@/components/ui';
import { errorMessage, fieldErrors } from '@/lib/errors';
import { useFeedLocation } from '@/lib/location';
import { colors, font, radius, space } from '@/theme';

// A business's branches: remove one, or add another. Branches can't be edited in place, since live
// loot keeps its branch's location: add the new place, then remove the old one.
export default function Branches() {
  const { location } = useFeedLocation();
  const queryClient = useQueryClient();
  const business = useQuery({
    queryKey: queryKeys.business.mine(),
    queryFn: getMyBusiness,
  });
  const [form, setForm] = useState(() =>
    emptyBranchForm(location ? { ...location } : null),
  );
  const [errors, setErrors] = useState({});

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ['business'] });
  const add = useMutation({
    mutationFn: (body) => addBranch(body),
    onSuccess: () => {
      setForm(emptyBranchForm(form.spot));
      refresh();
    },
    onError: (err) => setErrors(fieldErrors(err)),
  });
  const remove = useMutation({
    mutationFn: (branchId) => removeBranch({ branchId }),
    onSuccess: refresh,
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
  const branches = business.data.business.branchLocations;

  function confirmRemove(branch) {
    Alert.alert(
      `Remove ${branch.name}?`,
      'New loot can’t be posted there any more.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => remove.mutate(branch.branchId),
        },
      ],
    );
  }

  function submit() {
    const { body, errors: found } = checkBranchForm(form);
    setErrors(found);
    if (Object.keys(found).length === 0) add.mutate(body);
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[font.body, styles.muted]}>
          Where your loot is posted from. Moved? Add the new place, then remove
          the old one.
        </Text>
        {remove.isError ? (
          <Banner tone="error" text={errorMessage(remove.error)} />
        ) : null}
        {branches.map((b) => (
          <View key={b.branchId} style={styles.card}>
            <View style={styles.flex}>
              <Text style={font.heading}>{b.name}</Text>
              <Text style={[font.body, styles.muted]}>{b.address}</Text>
              {b.hours || b.phone ? (
                <Text style={font.small}>
                  {[b.hours, b.phone].filter(Boolean).join(' · ')}
                </Text>
              ) : null}
            </View>
            {branches.length > 1 ? (
              <Button
                title="Remove"
                variant="secondary"
                loading={remove.isPending && remove.variables === b.branchId}
                onPress={() => confirmRemove(b)}
              />
            ) : null}
          </View>
        ))}

        <Text style={[font.heading, styles.section]}>Add a branch</Text>
        <BranchFields
          value={form}
          onChange={setForm}
          errors={errors}
          withContact
        />
        {add.isError ? (
          <Banner tone="error" text={errorMessage(add.error)} />
        ) : null}
        <Button
          title="Add branch"
          variant="pro"
          onPress={submit}
          loading={add.isPending}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  muted: { color: colors.textMuted },
  section: { marginTop: space.md },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.pro,
  },
});
